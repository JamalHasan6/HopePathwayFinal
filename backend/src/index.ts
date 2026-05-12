import express from "express";
import cors from "cors";
import sessionRoutes from "./routes/session";

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json());

// Routes
app.use("/api/session", sessionRoutes);

// Health check
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "hope-pathways-backend" });
});

// FUTURE: WebSocket endpoint for real-time staff alerts on crisis escalation
// FUTURE: SMS/WhatsApp webhook endpoints for multi-channel entry
// FUTURE: Integration with local service directory API

app.listen(PORT, () => {
  console.log(`🌿 Hope Pathways backend running on http://localhost:${PORT}`);
});

export default app;
