"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.io = void 0;
require("dotenv/config");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const http_1 = require("http");
const socket_io_1 = require("socket.io");
const path_1 = __importDefault(require("path"));
const session_1 = __importDefault(require("./routes/session"));
const admin_1 = __importDefault(require("./routes/admin"));
const triage_1 = __importDefault(require("./routes/triage"));
const db_1 = require("./db");
const app = (0, express_1.default)();
const httpServer = (0, http_1.createServer)(app);
const allowedOrigins = [
    'http://localhost:5173',
    'http://localhost:3002',
    'https://happy-bush-0b1c48700.7.azurestaticapps.net'
];
exports.io = new socket_io_1.Server(httpServer, {
    cors: { origin: allowedOrigins, methods: ['GET', 'POST'] },
});
const PORT = process.env.PORT || 3001;
app.use((0, cors_1.default)({ origin: allowedOrigins }));
app.use(express_1.default.json());
app.use("/api/session", session_1.default);
app.use("/api/admin", admin_1.default);
app.use("/api/triage", triage_1.default);
// Serve admin dashboard
const adminDistPath = path_1.default.join(__dirname, 'admin');
// Admin static files (assets, index.html)
app.use('/admin', express_1.default.static(adminDistPath, { maxAge: '1h' }));
// Admin SPA fallback - serves index.html for all /admin routes that aren't files
app.use('/admin', (_req, res) => {
    res.sendFile(path_1.default.join(adminDistPath, 'index.html'), (err) => {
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
exports.io.on("connection", (socket) => {
    console.log(`Admin dashboard connected: ${socket.id}`);
    socket.on("disconnect", () => {
        console.log(`Admin dashboard disconnected: ${socket.id}`);
    });
});
(0, db_1.initDb)()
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
exports.default = app;
