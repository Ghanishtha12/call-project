"use client";

import { useEffect, useState, useRef } from "react";
import { useSearchParams } from "next/navigation";
import io from "socket.io-client";
import { createPeerConnection, getUserMedia as baseGetUserMedia, createOffer, createAnswer, addIceCandidate } from "../../lib/webrtc";

const socket = io("http://localhost:3000");

// Note: For local WebRTC testing, use different browsers or different network interfaces
// WebRTC may not work between two tabs in the same browser on localhost
// To test locally:
// 1. Open one tab in Chrome (http://localhost:3000/?user=Alice&role=caller)
// 2. Open another tab in Firefox/Edge (http://localhost:3000/?user=Bob&role=receiver)
// 3. Or use two different machines on the same network
// 4. Or use different network interfaces (e.g., WiFi and Ethernet)
//
// The WebRTC connection requires different network contexts to establish P2P connection.

export default function CallPage() {
  const searchParams = useSearchParams();

  const user = searchParams.get("user");
  const callType = searchParams.get("type") || "video"; // default to video
  const roomId = "demo-room";

  const [status, setStatus] = useState("idle");
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [role, setRole] = useState(null);
  const [callDuration, setCallDuration] = useState(0);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [facingMode, setFacingMode] = useState("user"); // front camera
  const peerConnectionRef = useRef(null);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);

  const getMediaConstraints = () => ({
    audio: true,
    video: callType === "video" ? { facingMode: facingMode } : false
  });

  const getUserMedia = async () => {
    const constraints = getMediaConstraints();
    return await baseGetUserMedia(constraints);
  };

  useEffect(() => {
    const handleConnect = () => {
      console.log("Socket connected");
      if (user) {
        socket.emit("join-room", { roomId, user });
      }
    };

    socket.on("connect", handleConnect);

    socket.on("role-assigned", ({ role }) => {
      console.log("Role assigned:", role);
      setRole(role);
    });

    socket.on("room-full", () => {
      alert("Room is full. Only 2 participants allowed.");
      // Perhaps redirect back or something
    });

    // If already connected, join room immediately
    if (socket.connected && user) {
      socket.emit("join-room", { roomId, user });
    }

    return () => {
      socket.off("connect", handleConnect);
      socket.off("role-assigned");
      socket.off("room-full");
    };
  }, [user]);

  useEffect(() => {
    if (!role) return;

    socket.on("call-accepted", () => {
      setStatus("connected");
    });

    socket.on("incoming-call", () => {
      if (role === "receiver") {
        setStatus("incoming");
      }
    });

    socket.on("user-joined", ({ user, role: userRole }) => {
      console.log(`User ${user} (${userRole}) joined the room`);
    });

    socket.on("call-rejected", () => {
      console.log("Call rejected");
      setStatus("rejected");
    });

    socket.on("call-cancelled", () => {
      console.log("Call cancelled");
      if (role === "caller") {
        setStatus("cancelled");
      } else {
        setStatus("idle");
      }
    });

    socket.on("offer", async ({ offer }) => {
      console.log("Offer received:", offer);
      if (role === "receiver") {
        await handleOffer(offer);
      }
    });

    socket.on("answer", async ({ answer }) => {
      console.log("Answer received:", answer);
      if (role === "caller") {
        await handleAnswer(answer);
      }
    });

    socket.on("ice-candidate", async ({ candidate }) => {
      console.log("ICE candidate received:", candidate);
      if (peerConnectionRef.current) {
        await addIceCandidate(peerConnectionRef.current, candidate);
      }
    });

    socket.on("call-ended", () => {
      console.log("Call ended");
      setStatus("idle");
      cleanup();
    });

    return () => {
      socket.off("call-accepted");
      socket.off("incoming-call");
      socket.off("call-rejected");
      socket.off("call-cancelled");
      socket.off("offer");
      socket.off("answer");
      socket.off("ice-candidate");
      socket.off("call-ended");
      socket.off("user-joined");
    };
  }, [role]);

  useEffect(() => {
    if (localStream && localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteStream && remoteVideoRef.current) {
      console.log("useEffect: Setting remote video srcObject from state");
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  useEffect(() => {
    let interval;
    if (status === "connected") {
      interval = setInterval(() => {
        setCallDuration(prev => prev + 1);
      }, 1000);
    } else {
      setCallDuration(0);
    }
    return () => clearInterval(interval);
  }, [status]);

  const initializePeerConnection = () => {
    const pc = createPeerConnection(
      (candidate) => socket.emit("ice-candidate", { roomId, candidate }),
      (stream) => {
        console.log("Remote stream received in initializePeerConnection:", stream);
        console.log("Remote stream tracks:", stream.getTracks());
        console.log("Setting remote stream state");
        setRemoteStream(stream);
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = stream;
          console.log("Remote video srcObject set");
        }
      }
    );
    peerConnectionRef.current = pc;
    return pc;
  };

const handleOffer = async (offer) => {
  console.log("Receiver handling offer:", offer);

  // 1️⃣ Create PeerConnection FIRST
  const pc = initializePeerConnection();
  console.log("Receiver PeerConnection created");

  // 2️⃣ Set remote description
  await pc.setRemoteDescription(offer);
  console.log("Receiver remote description set");

  // 3️⃣ Get local media (receiver gets media only after receiving offer)
  const stream = await getUserMedia();
  setLocalStream(stream);
  if (localVideoRef.current) {
    localVideoRef.current.srcObject = stream;
  }
  console.log("Receiver local media acquired, tracks:", stream.getTracks());

  // 4️⃣ Add tracks
  stream.getTracks().forEach(track => pc.addTrack(track, stream));
  console.log("Receiver tracks added");

  // 5️⃣ Create answer
  const answer = await createAnswer(pc);
  socket.emit("answer", { roomId, answer });
  console.log("Receiver answer sent:", answer);
};



  const handleAnswer = async (answer) => {
    console.log("Caller handling answer:", answer);
    if (peerConnectionRef.current) {
      await peerConnectionRef.current.setRemoteDescription(answer);
      console.log("Caller remote description set");
    } else {
      console.error("No PeerConnection for caller to handle answer");
    }
  };

  const startCall = async () => {
    console.log("Starting call...");
    setStatus("calling");
    socket.emit("call-user", { roomId });
    console.log("Emitted call-user event");

    // Initialize local media
    try {
      const stream = await getUserMedia();
      setLocalStream(stream);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      console.log("Caller local media acquired, tracks:", stream.getTracks());

      // Initialize peer connection
      const pc = initializePeerConnection();
      console.log("Caller PeerConnection created");

      stream.getTracks().forEach(track => pc.addTrack(track, stream));
      console.log("Caller tracks added");

      // Create and send offer
      const offer = await createOffer(pc);
      socket.emit("offer", { roomId, offer });
      console.log("Caller offer sent:", offer);
    } catch (error) {
      console.error("Error starting call:", error);
      setStatus("idle");
    }
  };

const acceptCall = () => {
  socket.emit("accept-call", { roomId });
  // Don't set status here - wait for "call-accepted" event from server
};


  const rejectCall = () => {
    socket.emit("reject-call", { roomId });
    setStatus("idle");
  };

  const cancelCall = () => {
    socket.emit("cancel-call", { roomId });
    setStatus("idle");
    cleanup();
  };

  const toggleMute = () => {
    if (localStream) {
      const audioTracks = localStream.getAudioTracks();
      audioTracks.forEach(track => {
        track.enabled = !track.enabled;
      });
      setIsMuted(!isMuted);
    }
  };

  const toggleCamera = () => {
    if (localStream) {
      const videoTracks = localStream.getVideoTracks();
      videoTracks.forEach(track => {
        track.enabled = !track.enabled;
      });
      setIsCameraOff(!isCameraOff);
    }
  };

  const flipCamera = async () => {
    const newFacingMode = facingMode === "user" ? "environment" : "user";
    setFacingMode(newFacingMode);
    
    if (localStream) {
      const videoTracks = localStream.getVideoTracks();
      videoTracks.forEach(track => track.stop());
      
      try {
        const newStream = await baseGetUserMedia({ audio: true, video: { facingMode: newFacingMode } });
        const newVideoTrack = newStream.getVideoTracks()[0];
        
        setLocalStream(prev => {
          const newStream = new MediaStream([newVideoTrack, ...prev.getAudioTracks()]);
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = newStream;
          }
          return newStream;
        });
        
        if (peerConnectionRef.current) {
          const sender = peerConnectionRef.current.getSenders().find(s => s.track?.kind === 'video');
          if (sender) {
            await sender.replaceTrack(newVideoTrack);
          }
        }
      } catch (error) {
        console.error("Error flipping camera:", error);
      }
    }
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      // Stop screen sharing, go back to camera
      if (localStream) {
        const videoTracks = localStream.getVideoTracks();
        videoTracks.forEach(track => track.stop());
        
        try {
          const newStream = await baseGetUserMedia({ audio: true, video: { facingMode: facingMode } });
          const newVideoTrack = newStream.getVideoTracks()[0];
          
          setLocalStream(prev => {
            const newStream = new MediaStream([newVideoTrack, ...prev.getAudioTracks()]);
            if (localVideoRef.current) {
              localVideoRef.current.srcObject = newStream;
            }
            return newStream;
          });
          
          if (peerConnectionRef.current) {
            const sender = peerConnectionRef.current.getSenders().find(s => s.track?.kind === 'video');
            if (sender) {
              await sender.replaceTrack(newVideoTrack);
            }
          }
        } catch (error) {
          console.error("Error stopping screen share:", error);
        }
      }
      setIsScreenSharing(false);
    } else {
      // Start screen sharing
      try {
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const screenVideoTrack = screenStream.getVideoTracks()[0];
        
        setLocalStream(prev => {
          const newStream = new MediaStream([screenVideoTrack, ...prev.getAudioTracks()]);
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = newStream;
          }
          return newStream;
        });
        
        if (peerConnectionRef.current) {
          const sender = peerConnectionRef.current.getSenders().find(s => s.track?.kind === 'video');
          if (sender) {
            await sender.replaceTrack(screenVideoTrack);
          }
        }
        
        screenVideoTrack.onended = () => {
          toggleScreenShare(); // Stop when user stops sharing
        };
        
        setIsScreenSharing(true);
      } catch (error) {
        console.error("Error starting screen share:", error);
      }
    }
  };

  const toggleSpeaker = () => {
    // In browsers, speaker toggle is not directly supported
    // This would require changing audio output device, but most browsers don't allow it
    alert("Speaker toggle not fully supported in browsers. Use device controls.");
  };

  const endCall = () => {
    socket.emit("end-call", { roomId });
    setStatus("idle");
    cleanup();
  };

  const cleanup = () => {
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
      setLocalStream(null);
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    setRemoteStream(null);
    setIsMuted(false);
    setIsCameraOff(false);
    setIsScreenSharing(false);
    setFacingMode("user");
    setCallDuration(0);
  };

  const formatDuration = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div
      style={{
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        background: callType === "video" ? "#0b1220" : "#000",
        color: "#fff",
      }}
    >
{/* Video Section - Only for video calls */}
{callType === "video" && (status === "connected" || status === "calling" || status === "incoming") && (
  <div style={{ flex: 1, position: "relative", background: "#000" }}>
  {/* Remote Video (BIG SCREEN) */}
  <video
    ref={remoteVideoRef}
    autoPlay
    playsInline
    style={{
      width: "100%",
      height: "100%",
      objectFit: "cover",
      background: "#000",
    }}
  />

  {/* Local Video (SMALL PiP) */}
  {localStream && (
    <video
      ref={localVideoRef}
      autoPlay
      playsInline
      muted
      style={{
        position: "absolute",
        bottom: "20px",
        right: "20px",
        width: "220px",
        height: "160px",
        objectFit: "cover",
        borderRadius: "10px",
        border: "2px solid white",
        zIndex: 10,
        background: "#000",
      }}
    />
  )}

  {/* Status Overlay */}
  {(status === "calling" || status === "incoming") && !remoteStream && (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "24px",
        background: "rgba(0,0,0,0.6)",
      }}
    >
      {status === "calling" ? "📞 Calling…" : "📲 Incoming Call…"}
    </div>
  )}
</div>
)}

{/* Audio Call Section */}
{callType === "audio" && (status === "connected" || status === "calling" || status === "incoming") && (
  <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#000" }}>
    {/* Avatar */}
    <div style={{
      width: "120px",
      height: "120px",
      borderRadius: "50%",
      background: "#4CAF50",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: "48px",
      marginBottom: "20px"
    }}>
      👤
    </div>
    
    {/* Name */}
    <h2 style={{ fontSize: "24px", marginBottom: "10px" }}>{user}</h2>
    
    {/* Status/Duration */}
    <p style={{ fontSize: "18px", color: "#ccc", marginBottom: "20px" }}>
      {status === "connected" ? formatDuration(callDuration) : 
       status === "calling" ? "Calling…" : 
       status === "incoming" ? "Incoming Call…" : status}
    </p>
  </div>
)}

      {/* Controls Section */}
      <div
        style={{
          padding: "20px",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          minHeight: (status === "connected" || status === "calling" || status === "incoming") ? "auto" : "100vh",
        }}
      >
        <div style={{ textAlign: "center" }}>
          {(() => {
            const isCaller = role === "caller";
            return (
              <>
                {isCaller && status === "idle" && (
                  <button
                    onClick={startCall}
                    style={{
                      padding: "12px 24px",
                      fontSize: "16px",
                      background: "#4CAF50",
                      color: "white",
                      border: "none",
                      borderRadius: "8px",
                      cursor: "pointer",
                    }}
                  >
                    {callType === "video" ? "📹 Call" : "📞 Call"}
                  </button>
                )}

                {status === "calling" && (
                  <>
                    <p>Calling...</p>
                    <button
                      onClick={cancelCall}
                      style={{
                        padding: "8px 16px",
                        background: "#f44336",
                        color: "white",
                        border: "none",
                        borderRadius: "4px",
                        cursor: "pointer",
                      }}
                    >
                      ❌ Cancel
                    </button>
                  </>
                )}

                {status === "incoming" && (
                  <>
                    <p>📲 Incoming {callType === "video" ? "Video" : "Voice"} Call</p>
                    <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
                      <button
                        onClick={acceptCall}
                        style={{
                          padding: "12px 24px",
                          background: "#4CAF50",
                          color: "white",
                          border: "none",
                          borderRadius: "8px",
                          cursor: "pointer",
                        }}
                      >
                        ✅ Accept
                      </button>
                      <button
                        onClick={rejectCall}
                        style={{
                          padding: "12px 24px",
                          background: "#f44336",
                          color: "white",
                          border: "none",
                          borderRadius: "8px",
                          cursor: "pointer",
                        }}
                      >
                        ❌ Reject
                      </button>
                    </div>
                  </>
                )}

                {status === "connected" && (
                  <div style={{ display: "flex", gap: "10px", justifyContent: "center", alignItems: "center", flexWrap: "wrap" }}>
                    <button
                      onClick={toggleMute}
                      style={{
                        padding: "12px 16px",
                        background: isMuted ? "#ff9800" : "#2196F3",
                        color: "white",
                        border: "none",
                        borderRadius: "50%",
                        width: "60px",
                        height: "60px",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "20px",
                      }}
                    >
                      {isMuted ? "🔇" : "🎤"}
                    </button>
                    
                    {callType === "video" && (
                      <>
                        <button
                          onClick={toggleCamera}
                          style={{
                            padding: "12px 16px",
                            background: isCameraOff ? "#ff9800" : "#2196F3",
                            color: "white",
                            border: "none",
                            borderRadius: "50%",
                            width: "60px",
                            height: "60px",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "20px",
                          }}
                        >
                          {isCameraOff ? "📷" : "📷"}
                        </button>
                        
                        <button
                          onClick={flipCamera}
                          style={{
                            padding: "12px 16px",
                            background: "#2196F3",
                            color: "white",
                            border: "none",
                            borderRadius: "50%",
                            width: "60px",
                            height: "60px",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "20px",
                          }}
                        >
                          🔄
                        </button>
                        
                        <button
                          onClick={toggleScreenShare}
                          style={{
                            padding: "12px 16px",
                            background: isScreenSharing ? "#ff9800" : "#2196F3",
                            color: "white",
                            border: "none",
                            borderRadius: "50%",
                            width: "60px",
                            height: "60px",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "20px",
                          }}
                        >
                          🖥️
                        </button>
                      </>
                    )}
                    
                    <button
                      onClick={toggleSpeaker}
                      style={{
                        padding: "12px 16px",
                        background: "#2196F3",
                        color: "white",
                        border: "none",
                        borderRadius: "50%",
                        width: "60px",
                        height: "60px",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "20px",
                      }}
                    >
                      🔊
                    </button>
                    
                    <button
                      onClick={endCall}
                      style={{
                        padding: "12px 16px",
                        background: "#f44336",
                        color: "white",
                        border: "none",
                        borderRadius: "50%",
                        width: "60px",
                        height: "60px",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "20px",
                      }}
                    >
                      📞
                    </button>
                  </div>
                )}

                {(status === "rejected" || status === "cancelled") && (
                  <p>❌ {status === "rejected" ? "Call Rejected" : "Call Cancelled"}</p>
                )}
              </>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
