import express from "express";
import http from "http";
import { WebSocketServer, WebSocket } from "ws";
import { handleChunkConnection } from "./ws/chunks";
import { initializeDatabase } from "./db";
import { authRouter } from "./routes/auth";
import { contactsRouter } from "./routes/contacts";
import { sessionsRouter } from "./routes/sessions";
import { downloadRouter } from "./routes/download";
import { wipeRouter } from "./routes/wipe";
import { authMiddleware } from "./middleware/auth";

const app = express();
app.use(express.json());
app.use((_req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (_req.method === "OPTIONS") { res.sendStatus(204); return; }
  next();
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws/chunks" });

wss.on("connection", async (ws: WebSocket, req) => {
  const url = new URL(req.url || "", `http://${req.headers.host}`);
  const sessionId = url.searchParams.get("sessionId");
  const userId = url.searchParams.get("userId");

  if (!sessionId || !userId) {
    ws.close(4001, "Missing sessionId or userId");
    return;
  }

  handleChunkConnection(ws, userId, sessionId);
});

// Health check
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Public routes
app.use("/auth", authRouter);
app.use("/download", downloadRouter);
app.use("/wipe", wipeRouter);

// Protected routes
app.use("/contacts", authMiddleware, contactsRouter);
app.use("/sessions", authMiddleware, sessionsRouter);

const PORT = process.env.PORT || 3001;

export async function startServer() {
  await initializeDatabase();
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
  return server;
}

export { app, server };

// Auto-start when run directly
if (require.main === module) {
  startServer();
}
