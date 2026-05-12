import "dotenv/config";
import express from "express";
import cors from "cors";
import { createServer } from "http";
import { Server } from "socket.io";
import sessionRoutes from "./routes/session";
import adminRoutes from "./routes/admin";
import triageRoutes from "./routes/triage";
import { initDb } from "./db";

const app = express();
const httpServer = createServer(app);

export const io = new Server(httpServer, {
  cors: { origin: ['http://localhost:5173', 'http://localhost:3002'], methods: ['GET', 'POST'] },
});

const PORT = process.env.PORT || 3001;

app.use(cors({ origin: ['http://localhost:5173', 'http://localhost:3002'] }));
app.use(express.json());

app.use("/api/session", sessionRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/triage", triageRoutes);

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "hope-pathways-backend" });
});

io.on("connection", (socket) => {
  console.log(`Admin dashboard connected: ${socket.id}`);
  socket.on("disconnect", () => {
    console.log(`Admin dashboard disconnected: ${socket.id}`);
  });
});

initDb()
  .then(() => {
    httpServer.listen(PORT, () => {
      console.log(`🌿 Hope Pathways backend running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.warn("⚠️  Failed to connect to Azure SQL:", err.message);
    console.warn("Starting backend without database. Some features will be unavailable.");
    httpServer.listen(PORT, () => {
      console.log(`🌿 Hope Pathways backend running on http://localhost:${PORT} (without DB)`);
    });
  });

export default app;
