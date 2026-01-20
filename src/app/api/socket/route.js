import { Server } from "socket.io";

let io;

export async function GET(req) {
  if (!io) {
    io = new Server(globalThis.server, {
      path: "/api/socket",
      cors: { origin: "*" },
    });

    const users = {};

    io.on("connection", (socket) => {
      socket.on("join", (username) => {
        users[username] = socket.id;
        io.emit("users", Object.keys(users));
      });

      socket.on("call-user", ({ to, offer }) => {
        io.to(users[to]).emit("incoming-call", {
          from: socket.id,
          offer,
        });
      });

      socket.on("answer-call", ({ to, answer }) => {
        io.to(to).emit("call-answered", answer);
      });

      socket.on("disconnect", () => {
        for (const user in users) {
          if (users[user] === socket.id) {
            delete users[user];
          }
        }
        io.emit("users", Object.keys(users));
      });
    });
  }

  return new Response("Socket initialized");
}
