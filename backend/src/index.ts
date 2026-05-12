import "dotenv/config";
import express from "express";
import cors from "cors";
import { createServer } from "http";
import { Server } from "socket.io";
import path from "path";
import sessionRoutes from "./routes/session";
import adminRoutes from "./routes/admin";
import triageRoutes from "./routes/triage";
import { initDb } from "./db";

const app = express();
const httpServer = createServer(app);

const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3002',
  'https://happy-bush-0b1c48700.7.azurestaticapps.net'
];

export const io = new Server(httpServer, {
  cors: { origin: allowedOrigins, methods: ['GET', 'POST'] },
});

const PORT = process.env.PORT || 3001;

app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

app.use("/api/session", sessionRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/triage", triageRoutes);

// Serve admin dashboard
const adminDistPath = path.join(__dirname, 'admin');

// Admin static files (assets, index.html)
app.use('/admin', express.static(adminDistPath, { maxAge: '1h' }));

// Admin SPA fallback - serves index.html for all /admin routes that aren't files
app.use('/admin', (_req, res) => {
  res.sendFile(path.join(adminDistPath, 'index.html'), (err) => {
    if (err) {
      console.error('Failed to serve admin dashboard:', err);
      res.status(404).send('Admin dashboard not found');
    }
  });
});

app.get("/", (_req, res) => {
  res.json({
    message: "Hope Pathways backend is running",
    health: "/api/health",
    admin: "/admin",
  });
});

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
