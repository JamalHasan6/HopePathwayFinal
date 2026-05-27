"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const crypto_1 = require("crypto");
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const db_1 = require("../db");
const index_1 = require("../index");
const aiTriage_1 = require("../services/aiTriage");
const sessionCreateLimiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 20,
    message: { error: "Too many sessions created, please try again later" },
    standardHeaders: true,
    legacyHeaders: false,
});
const answerLimiter = (0, express_rate_limit_1.default)({
    windowMs: 60 * 1000, // 1 minute
    max: 60,
    message: { error: "Too many requests, please slow down" },
    standardHeaders: true,
    legacyHeaders: false,
});
const router = (0, express_1.Router)();
// POST /api/session — create anonymous session
router.post("/", sessionCreateLimiter, async (_req, res) => {
    try {
        const id = (0, crypto_1.randomUUID)();
        const created_at = new Date().toISOString();
        (0, db_1.createSession)(id, created_at);
        const row = (0, db_1.getSessionById)(id);
        index_1.io.emit("session_created", row);
        res.status(201).json({ sessionId: id });
    }
    catch (err) {
        console.error("[POST /api/session]", err);
        res.status(500).json({ error: "Failed to create session" });
    }
});
// POST /api/session/:id/answer — submit a step answer
router.post("/:id/answer", answerLimiter, async (req, res) => {
    try {
        const { id } = req.params;
        const { step, answer } = req.body;
        const existing = (0, db_1.getSessionById)(id);
        if (!existing) {
            res.status(404).json({ error: "Session not found" });
            return;
        }
        (0, db_1.insertAnswer)(id, step, answer);
        // Real-time crisis escalation for immediate safety language
        if ((0, aiTriage_1.hasCrisisSignal)(answer)) {
            (0, db_1.upsertCrisisFromSignal)(id);
            const updated = (0, db_1.getSessionById)(id);
            index_1.io.emit("crisis_alert", { session: updated, latestAnswer: answer, step, detectedAt: new Date().toISOString() });
            index_1.io.emit("new_triage", updated);
        }
        res.json({ ok: true, step, answer });
    }
    catch (err) {
        console.error("[POST /api/session/:id/answer]", err);
        res.status(500).json({ error: "Failed to save answer" });
    }
});
// POST /api/session/:id/details — save contact details while chat continues
router.post("/:id/details", async (req, res) => {
    try {
        const { id } = req.params;
        const { name, email, phone, address, wantsCall, notes, flags } = req.body;
        const existing = (0, db_1.getSessionById)(id);
        if (!existing) {
            res.status(404).json({ error: "Session not found" });
            return;
        }
        const flagsJson = flags && flags.length > 0 ? JSON.stringify(flags) : null;
        (0, db_1.patchSession)(id, {
            name: name ?? null,
            email: email ?? null,
            phone: phone ?? null,
            address: address ?? null,
            wants_call: wantsCall ?? null,
            notes: notes ?? null,
            flags: flagsJson,
        });
        const row = (0, db_1.getSessionById)(id);
        index_1.io.emit("new_triage", row);
        res.json({ ok: true });
    }
    catch (err) {
        console.error("[POST /api/session/:id/details]", err);
        res.status(500).json({ error: "Failed to save details" });
    }
});
// POST /api/session/:id/complete — finalise triage, optionally save contact info
router.post("/:id/complete", async (req, res) => {
    try {
        const { id } = req.params;
        const { name, email, phone, address, wantsCall, notes, resultType, flags } = req.body;
        const existing = (0, db_1.getSessionById)(id);
        if (!existing) {
            res.status(404).json({ error: "Session not found" });
            return;
        }
        const answers = (0, db_1.getAnswers)(id);
        const crisis_level = resultType ?? determineResult(answers);
        const completed_at = new Date().toISOString();
        const flagsJson = flags && flags.length > 0 ? JSON.stringify(flags) : null;
        (0, db_1.patchSession)(id, {
            crisis_level,
            status: "completed",
            completed_at,
            name: name ?? null,
            email: email ?? null,
            phone: phone ?? null,
            address: address ?? null,
            wants_call: wantsCall ?? null,
            notes: notes ?? null,
            flags: flagsJson,
        });
        const row = (0, db_1.getSessionById)(id);
        index_1.io.emit("new_triage", row);
        const result = { resultType: crisis_level, sessionId: id };
        res.json(result);
    }
    catch (err) {
        console.error("[POST /api/session/:id/complete]", err);
        res.status(500).json({ error: "Failed to complete session" });
    }
});
// GET /api/session/:id — retrieve session (for result page)
router.get("/:id", async (req, res) => {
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
        console.error("[GET /api/session/:id]", err);
        res.status(500).json({ error: "Failed to retrieve session" });
    }
});
// GET /api/session/:id/human-messages — fetch all human chat messages for a session
router.get("/:id/human-messages", async (req, res) => {
    try {
        const { id } = req.params;
        const existing = (0, db_1.getSessionById)(id);
        if (!existing) {
            res.status(404).json({ error: "Session not found" });
            return;
        }
        const result = (0, db_1.getHumanMessages)(id);
        res.json(result);
    }
    catch (err) {
        console.error("[GET /api/session/:id/human-messages]", err);
        res.status(500).json({ error: "Failed to fetch messages" });
    }
});
// POST /api/session/:id/human-message — send a human chat message (admin or user)
router.post("/:id/human-message", async (req, res) => {
    try {
        const { id } = req.params;
        const { message, sender } = req.body;
        if (!message || !["admin", "user"].includes(sender)) {
            res.status(400).json({ error: "message and sender ('admin'|'user') are required" });
            return;
        }
        const existing = (0, db_1.getSessionById)(id);
        if (!existing) {
            res.status(404).json({ error: "Session not found" });
            return;
        }
        const created_at = new Date().toISOString();
        const msgId = (0, db_1.insertHumanMessage)(id, sender, message, created_at);
        const msgPayload = { id: msgId, sessionId: id, sender, message, created_at };
        // Emit to the specific session room so user frontend can receive it
        index_1.io.to(`session:${id}`).emit("human_message", msgPayload);
        // Also emit to admin room so admin chat panel updates
        index_1.io.emit("human_message", msgPayload);
        res.json({ ok: true });
    }
    catch (err) {
        console.error("[POST /api/session/:id/human-message]", err);
        res.status(500).json({ error: "Failed to send message" });
    }
});
function determineResult(answers) {
    let crisis = false;
    let type = "hub";
    for (const a of answers) {
        if (a.answer === "Yes, immediate danger" || a.answer === "I need urgent help") {
            crisis = true;
        }
        if (a.answer === "Talk to someone")
            type = "peer";
        if (a.answer === "Get practical information" || a.answer === "I just want information")
            type = "info";
        if (a.answer === "Find local support")
            type = "hub";
    }
    return crisis ? "crisis" : type;
}
// POST /api/session/:id/message — user sends a chat message (for live human chat)
router.post("/:id/message", answerLimiter, async (req, res) => {
    try {
        const { id } = req.params;
        const { message } = req.body;
        if (!message?.trim()) {
            res.status(400).json({ error: "message is required" });
            return;
        }
        const existing = (0, db_1.getSessionById)(id);
        if (!existing) {
            res.status(404).json({ error: "Session not found" });
            return;
        }
        const created_at = new Date().toISOString();
        const msgId = (0, db_1.insertHumanMessage)(id, "user", message.trim(), created_at);
        const msgPayload = { id: msgId, sessionId: id, sender: "user", message: message.trim(), created_at };
        // Emit to session room AND globally so admin dashboard picks it up
        // even if the admin socket hasn't joined this specific room yet.
        index_1.io.to(`session:${id}`).emit("human_message", msgPayload);
        index_1.io.emit("human_message", msgPayload);
        res.json({ ok: true, ...msgPayload });
    }
    catch (err) {
        console.error("[POST /api/session/:id/message]", err);
        res.status(500).json({ error: "Failed to send message" });
    }
});
exports.default = router;
