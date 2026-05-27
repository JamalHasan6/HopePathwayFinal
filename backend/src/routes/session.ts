import { Router, Request, Response } from "express";
import { randomUUID } from "crypto";
import rateLimit from "express-rate-limit";
import {
  createSession,
  getAnswers,
  getHumanMessages,
  getSessionById,
  insertAnswer,
  patchSession,
  upsertCrisisFromSignal,
  insertHumanMessage,
} from "../db";
import { io } from "../index";
import { CheckInAnswer, ContactInfo, ResultType, TriageResult } from "../types";
import { hasCrisisSignal } from "../services/aiTriage";

const sessionCreateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  message: { error: "Too many sessions created, please try again later" },
  standardHeaders: true,
  legacyHeaders: false,
});

const answerLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 60,
  message: { error: "Too many requests, please slow down" },
  standardHeaders: true,
  legacyHeaders: false,
});

const router = Router();

// POST /api/session — create anonymous session
router.post("/", sessionCreateLimiter, async (_req: Request, res: Response) => {
  try {
    const id = randomUUID();
    const created_at = new Date().toISOString();
    createSession(id, created_at);
    const row = getSessionById(id);
    io.emit("session_created", row);
    res.status(201).json({ sessionId: id });
  } catch (err) {
    console.error("[POST /api/session]", err);
    res.status(500).json({ error: "Failed to create session" });
  }
});

// POST /api/session/:id/answer — submit a step answer
router.post("/:id/answer", answerLimiter, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { step, answer } = req.body as CheckInAnswer;
    const existing = getSessionById(id);

    if (!existing) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    insertAnswer(id, step, answer);

    // Real-time crisis escalation for immediate safety language
    if (hasCrisisSignal(answer)) {
      upsertCrisisFromSignal(id);

      const updated = getSessionById(id);
      io.emit("crisis_alert", { session: updated, latestAnswer: answer, step, detectedAt: new Date().toISOString() });
      io.emit("new_triage", updated);
    }

    res.json({ ok: true, step, answer });
  } catch (err) {
    console.error("[POST /api/session/:id/answer]", err);
    res.status(500).json({ error: "Failed to save answer" });
  }
});

// POST /api/session/:id/details — save contact details while chat continues
router.post("/:id/details", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, email, phone, address, wantsCall, notes, flags } = req.body as ContactInfo;
    const existing = getSessionById(id);

    if (!existing) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const flagsJson = flags && flags.length > 0 ? JSON.stringify(flags) : null;

    patchSession(id, {
      name: name ?? null,
      email: email ?? null,
      phone: phone ?? null,
      address: address ?? null,
      wants_call: wantsCall ?? null,
      notes: notes ?? null,
      flags: flagsJson,
    });

    const row = getSessionById(id);
    io.emit("new_triage", row);

    res.json({ ok: true });
  } catch (err) {
    console.error("[POST /api/session/:id/details]", err);
    res.status(500).json({ error: "Failed to save details" });
  }
});

// POST /api/session/:id/complete — finalise triage, optionally save contact info
router.post("/:id/complete", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, email, phone, address, wantsCall, notes, resultType, flags } = req.body as ContactInfo;
    const existing = getSessionById(id);

    if (!existing) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const answers = getAnswers(id) as CheckInAnswer[];
    const crisis_level: ResultType = resultType ?? determineResult(answers);
    const completed_at = new Date().toISOString();
    const flagsJson = flags && flags.length > 0 ? JSON.stringify(flags) : null;

    patchSession(id, {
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

    const row = getSessionById(id);
    io.emit("new_triage", row);

    const result: TriageResult = { resultType: crisis_level, sessionId: id };
    res.json(result);
  } catch (err) {
    console.error("[POST /api/session/:id/complete]", err);
    res.status(500).json({ error: "Failed to complete session" });
  }
});

// GET /api/session/:id — retrieve session (for result page)
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const session = getSessionById(id);

    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const answers = getAnswers(id);

    res.json({ ...session, answers });
  } catch (err) {
    console.error("[GET /api/session/:id]", err);
    res.status(500).json({ error: "Failed to retrieve session" });
  }
});

// GET /api/session/:id/human-messages — fetch all human chat messages for a session
router.get("/:id/human-messages", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const existing = getSessionById(id);

    if (!existing) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const result = getHumanMessages(id);

    res.json(result);
  } catch (err) {
    console.error("[GET /api/session/:id/human-messages]", err);
    res.status(500).json({ error: "Failed to fetch messages" });
  }
});

// POST /api/session/:id/human-message — send a human chat message (admin or user)
router.post("/:id/human-message", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { message, sender } = req.body as { message: string; sender: "admin" | "user" };

    if (!message || !["admin", "user"].includes(sender)) {
      res.status(400).json({ error: "message and sender ('admin'|'user') are required" });
      return;
    }

    const existing = getSessionById(id);

    if (!existing) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const created_at = new Date().toISOString();
    const msgId = insertHumanMessage(id, sender, message, created_at);

    const msgPayload = { id: msgId, sessionId: id, sender, message, created_at };
    // Emit to the specific session room so user frontend can receive it
    io.to(`session:${id}`).emit("human_message", msgPayload);
    // Also emit to admin room so admin chat panel updates
    io.emit("human_message", msgPayload);

    res.json({ ok: true });
  } catch (err) {
    console.error("[POST /api/session/:id/human-message]", err);
    res.status(500).json({ error: "Failed to send message" });
  }
});

function determineResult(answers: CheckInAnswer[]): ResultType {
  let crisis = false;
  let type: ResultType = "hub";

  for (const a of answers) {
    if (a.answer === "Yes, immediate danger" || a.answer === "I need urgent help") {
      crisis = true;
    }
    if (a.answer === "Talk to someone") type = "peer";
    if (a.answer === "Get practical information" || a.answer === "I just want information") type = "info";
    if (a.answer === "Find local support") type = "hub";
  }

  return crisis ? "crisis" : type;
}

// POST /api/session/:id/message — user sends a chat message (for live human chat)
router.post("/:id/message", answerLimiter, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { message } = req.body as { message: string };

    if (!message?.trim()) {
      res.status(400).json({ error: "message is required" });
      return;
    }

    const existing = getSessionById(id);

    if (!existing) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const created_at = new Date().toISOString();
    const msgId = insertHumanMessage(id, "user", message.trim(), created_at);
    const msgPayload = { id: msgId, sessionId: id, sender: "user", message: message.trim(), created_at };
    // Emit to session room AND globally so admin dashboard picks it up
    // even if the admin socket hasn't joined this specific room yet.
    io.to(`session:${id}`).emit("human_message", msgPayload);
    io.emit("human_message", msgPayload);

    res.json({ ok: true, ...msgPayload });
  } catch (err) {
    console.error("[POST /api/session/:id/message]", err);
    res.status(500).json({ error: "Failed to send message" });
  }
});

export default router;
