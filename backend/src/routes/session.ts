import { Router, Request, Response } from "express";
import { randomUUID } from "crypto";
import rateLimit from "express-rate-limit";
import db from "../db";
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
router.post("/", sessionCreateLimiter, (_req: Request, res: Response) => {
  const id = randomUUID();
  const created_at = new Date().toISOString();

  db.prepare(
    "INSERT INTO triage_sessions (id, created_at) VALUES (?, ?)"
  ).run(id, created_at);

  const row = db.prepare("SELECT * FROM triage_sessions WHERE id = ?").get(id);

  // Notify admin dashboard of new session in real-time
  io.emit("session_created", row);

  res.status(201).json({ sessionId: id });
});

// POST /api/session/:id/answer — submit a step answer
router.post("/:id/answer", answerLimiter, (req: Request, res: Response) => {
  const { id } = req.params;
  const { step, answer } = req.body as CheckInAnswer;

  const session = db
    .prepare("SELECT id, crisis_level FROM triage_sessions WHERE id = ?")
    .get(id) as { id: string; crisis_level: ResultType | null } | undefined;
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  db.prepare(
    "INSERT INTO session_answers (session_id, step, answer) VALUES (?, ?, ?)"
  ).run(id, step, answer);

  // Immediate escalation for suicidal/self-harm language during an active chat.
  if (hasCrisisSignal(answer)) {
    const alreadyCrisis = session.crisis_level === "crisis";
    if (!alreadyCrisis) {
      db.prepare(
        "UPDATE triage_sessions SET crisis_level = 'crisis', notes = COALESCE(notes, ?) WHERE id = ?"
      ).run("Immediate crisis language detected during active chat.", id);
    }

    const updated = db.prepare("SELECT * FROM triage_sessions WHERE id = ?").get(id);
    io.emit("crisis_alert", {
      session: updated,
      latestAnswer: answer,
      step,
      detectedAt: new Date().toISOString(),
    });
    io.emit("new_triage", updated);
  }

  res.json({ ok: true, step, answer });
});

// POST /api/session/:id/details — save contact details while chat continues
router.post("/:id/details", (req: Request, res: Response) => {
  const { id } = req.params;
  const { name, email, phone, address, wantsCall, notes, flags } = req.body as ContactInfo;

  const session = db.prepare("SELECT id FROM triage_sessions WHERE id = ?").get(id);
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const flagsJson = flags && flags.length > 0 ? JSON.stringify(flags) : null;

  db.prepare(`
    UPDATE triage_sessions
    SET name = COALESCE(?, name),
        email = COALESCE(?, email),
        phone = COALESCE(?, phone),
        address = COALESCE(?, address),
        wants_call = COALESCE(?, wants_call),
        notes = COALESCE(?, notes),
        flags = COALESCE(?, flags)
    WHERE id = ?
  `).run(
    name ?? null,
    email ?? null,
    phone ?? null,
    address ?? null,
    wantsCall ?? null,
    notes ?? null,
    flagsJson,
    id
  );

  const row = db.prepare("SELECT * FROM triage_sessions WHERE id = ?").get(id);
  io.emit("new_triage", row);

  res.json({ ok: true });
});

// POST /api/session/:id/complete — finalise triage, optionally save contact info
router.post("/:id/complete", (req: Request, res: Response) => {
  const { id } = req.params;
  const { name, email, phone, address, wantsCall, notes, resultType, flags } = req.body as ContactInfo;

  const session = db.prepare("SELECT id FROM triage_sessions WHERE id = ?").get(id);
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const answers = db
    .prepare("SELECT step, answer FROM session_answers WHERE session_id = ? ORDER BY step")
    .all(id) as CheckInAnswer[];

  // Use the frontend-determined result if provided, otherwise derive from answers
  const crisis_level: ResultType = resultType ?? determineResult(answers);
  const completed_at = new Date().toISOString();
  const flagsJson = flags && flags.length > 0 ? JSON.stringify(flags) : null;

  db.prepare(`
    UPDATE triage_sessions
    SET crisis_level = ?, status = 'completed', completed_at = ?,
        name = ?, email = ?, phone = ?, address = ?, wants_call = ?, notes = ?, flags = ?
    WHERE id = ?
  `).run(
    crisis_level,
    completed_at,
    name ?? null,
    email ?? null,
    phone ?? null,
    address ?? null,
    wantsCall ?? null,
    notes ?? null,
    flagsJson,
    id
  );

  const row = db.prepare("SELECT * FROM triage_sessions WHERE id = ?").get(id);

  // Emit real-time event to admin dashboard
  io.emit("new_triage", row);

  const result: TriageResult = { resultType: crisis_level, sessionId: id };
  res.json(result);
});

// GET /api/session/:id — retrieve session (for result page)
router.get("/:id", (req: Request, res: Response) => {
  const { id } = req.params;
  const session = db.prepare("SELECT * FROM triage_sessions WHERE id = ?").get(id);

  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const answers = db
    .prepare("SELECT step, answer FROM session_answers WHERE session_id = ? ORDER BY step")
    .all(id);

  res.json({ ...session as object, answers });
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

export default router;
