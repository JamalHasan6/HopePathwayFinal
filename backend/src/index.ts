import "dotenv/config";
import express from "express";
import cors from "cors";
import { createServer } from "http";
import { Server } from "socket.io";
import sessionRoutes from "./routes/session";
import adminRoutes from "./routes/admin";
import triageRoutes from "./routes/triage";

const isProduction = process.env.NODE_ENV === "production";
const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:3002",
  "http://localhost:3003",
  "http://localhost:8081",
];
const validatedOrigins = (process.env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter((origin) => {
    if (!origin) return false;
    try {
      const parsed = new URL(origin);
      return parsed.protocol === "https:" || (!isProduction && parsed.protocol === "http:");
    } catch {
      return false;
    }
  });

if (isProduction && validatedOrigins.length === 0) {
  throw new Error("ALLOWED_ORIGINS must be set with HTTPS origins in production");
}

const corsOrigins = validatedOrigins.length > 0 ? validatedOrigins : DEFAULT_ALLOWED_ORIGINS;

const app = express();
const httpServer = createServer(app);

export const io = new Server(httpServer, {
  cors: { origin: corsOrigins, methods: ["GET", "POST"] },
});

const PORT = process.env.PORT || 3001;

app.use(cors({ origin: corsOrigins }));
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

httpServer.listen(PORT, () => {
  console.log(`🌿 Hope Pathways backend running on port ${PORT}`);
});

export default app;
