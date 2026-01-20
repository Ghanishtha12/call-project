const { createServer } = require("http");
const { parse } = require("url");
const next = require("next");
const { Server } = require("socket.io");

const dev = process.env.NODE_ENV !== "production";
const app = next({ dev });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handle(req, res, parsedUrl);
  });

  const io = new Server(server);

  const rooms = {}; // roomId -> array of sockets

  io.on("connection", (socket) => {
    console.log("🟢 Connected:", socket.id);

    socket.on("join-room", ({ roomId, user }) => {
      if (!rooms[roomId]) rooms[roomId] = [];

      const role = rooms[roomId].length === 0 ? "caller" : "receiver";
      rooms[roomId].push(socket);
      socket.data = { user, role };
      socket.emit("role-assigned", { role });
      socket.join(roomId);
      console.log(`User ${user} (${role}) joined room ${roomId}`);
      socket.to(roomId).emit("user-joined", { user, role });
    });

    socket.on("call-user", ({ roomId }) => {
      console.log(`Call initiated in room ${roomId}`);
      socket.to(roomId).emit("incoming-call");
    });

    socket.on("accept-call", ({ roomId }) => {
      console.log(`Call accepted in room ${roomId}`);
      io.to(roomId).emit("call-accepted");
    });

    socket.on("reject-call", ({ roomId }) => {
      console.log(`Call rejected in room ${roomId}`);
      io.to(roomId).emit("call-rejected");
    });

    socket.on("cancel-call", ({ roomId }) => {
      console.log(`Call cancelled in room ${roomId}`);
      io.to(roomId).emit("call-cancelled");
    });

    socket.on("offer", ({ roomId, offer }) => {
      socket.to(roomId).emit("offer", { offer });
    });

    socket.on("answer", ({ roomId, answer }) => {
      socket.to(roomId).emit("answer", { answer });
    });

    socket.on("ice-candidate", ({ roomId, candidate }) => {
      socket.to(roomId).emit("ice-candidate", { candidate });
    });

    socket.on("end-call", ({ roomId }) => {
      io.to(roomId).emit("call-ended");
    });

    socket.on("disconnect", () => {
      console.log("🔴 Disconnected:", socket.id);
      // Remove from rooms
      for (const roomId in rooms) {
        const index = rooms[roomId].indexOf(socket);
        if (index !== -1) {
          rooms[roomId].splice(index, 1);
          socket.to(roomId).emit("user-left", { user: socket.data.user });
        }
      }
    });
  });

  server.listen(3000, () => {
    console.log("🚀 Running on http://localhost:3000");
  });
});
