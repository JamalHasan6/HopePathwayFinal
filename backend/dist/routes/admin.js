"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const db_1 = require("../db");
const index_1 = require("../index");
const router = (0, express_1.Router)();
router.get("/sessions", async (_req, res) => {
    try {
        const result = (0, db_1.listSessions)();
        res.json(result);
    }
    catch (err) {
        console.error("[GET /api/admin/sessions]", err);
        res.json([]);
    }
});
router.get("/sessions/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const session = (0, db_1.getSessionById)(id);
        if (!session) {
            res.status(404).json({ error: "Session not found" });
            return;
        }
        const answers = (0, db_1.getAnswers)(id);
        res.json({ ...session, answers });
    }
    catch (err) {
        console.error("[GET /api/admin/sessions/:id]", err);
        res.json({ error: "Session not found or database unavailable", answers: [] });
    }
});
router.get("/sessions/:id/human-messages", async (req, res) => {
    try {
        const { id } = req.params;
        const result = (0, db_1.getHumanMessages)(id);
        res.json(result);
    }
    catch (err) {
        console.error("[GET /api/admin/sessions/:id/human-messages]", err);
        res.status(500).json({ error: "Failed to fetch messages" });
    }
});
router.post("/sessions/:id/human-message", async (req, res) => {
    try {
        const { id } = req.params;
        const { message } = req.body;
        if (!message?.trim()) {
            res.status(400).json({ error: "message is required" });
            return;
        }
        const check = (0, db_1.getSessionById)(id);
        if (!check) {
            res.status(404).json({ error: "Session not found" });
            return;
        }
        const created_at = new Date().toISOString();
        const msgId = (0, db_1.insertHumanMessage)(id, "admin", message.trim(), created_at);
        const msgPayload = { id: msgId, sessionId: id, sender: "admin", message: message.trim(), created_at };
        index_1.io.to(`session:${id}`).emit("human_message", msgPayload);
        res.json({ ok: true, ...msgPayload });
    }
    catch (err) {
        console.error("[POST /api/admin/sessions/:id/human-message]", err);
        res.status(500).json({ error: "Failed to send message" });
    }
});
exports.default = router;
