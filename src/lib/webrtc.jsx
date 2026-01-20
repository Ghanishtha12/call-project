export function createPeerConnection(onIceCandidate, onRemoteStream) {
  const pc = new RTCPeerConnection({
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun2.l.google.com:19302" },
      { urls: "stun:stun3.l.google.com:19302" },
      { urls: "stun:stun4.l.google.com:19302" },
      // Public STUN servers
      { urls: "stun:stun.stunprotocol.org:3478" },
      { urls: "stun:stun.sipgate.net:3478" },
    ],
    iceTransportPolicy: 'all',
    bundlePolicy: 'balanced',
    rtcpMuxPolicy: 'require',
    iceCandidatePoolSize: 10,
  });

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      console.log("ICE candidate generated:", event.candidate);
      onIceCandidate(event.candidate);
    } else {
      console.log("ICE candidate gathering complete");
    }
  };

  pc.ontrack = (event) => {
    console.log("Remote track received:", event);
    console.log("Track kind:", event.track.kind);
    console.log("Track enabled:", event.track.enabled);
    console.log("Track readyState:", event.track.readyState);

    if (event.streams && event.streams.length > 0) {
      const stream = event.streams[0];
      console.log("Remote stream:", stream);
      console.log("Stream active:", stream.active);
      console.log("Stream tracks:", stream.getTracks());

      // Add the track to the stream if it's not already there
      if (!stream.getTracks().includes(event.track)) {
        stream.addTrack(event.track);
        console.log("Added track to stream");
      }

      stream.getTracks().forEach(track => {
        console.log("Stream track:", track.kind, track.enabled, track.readyState);
      });

      if (stream.getTracks().length > 0) {
        console.log("Stream has tracks, calling onRemoteStream");
        alert(`Remote stream received with ${stream.getTracks().length} tracks`);
        onRemoteStream(stream);
      } else {
        console.log("Stream has no tracks after adding");
      }
    } else {
      console.log("No streams in ontrack event");
      // Create a new stream and add the track
      const stream = new MediaStream();
      stream.addTrack(event.track);
      console.log("Created new stream with track");
      onRemoteStream(stream);
    }
  };

  pc.oniceconnectionstatechange = () => {
    console.log("ICE connection state:", pc.iceConnectionState);
  };

  pc.onconnectionstatechange = () => {
    console.log("Connection state:", pc.connectionState);
  };

  pc.onnegotiationneeded = () => {
    console.log("Negotiation needed");
  };

  return pc;
}


export const getUserMedia = async (constraints = { video: true, audio: true }) => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    return stream;
  } catch (error) {
    console.error("Error accessing media devices:", error);
    throw error;
  }
};

export const createOffer = async (pc) => {
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  return offer;
};

export const createAnswer = async (pc) => {
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  return answer;
};

export const addIceCandidate = async (pc, candidate) => {
  if (candidate) {
    await pc.addIceCandidate(new RTCIceCandidate(candidate));
  }
};
