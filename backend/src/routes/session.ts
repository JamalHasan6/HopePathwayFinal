import { Router, Request, Response } from "express";
import { randomUUID } from "crypto";
import db from "../db";
import { io } from "../index";
import { CheckInAnswer, ContactInfo, ResultType, TriageResult } from "../types";

const router = Router();

// POST /api/session — create anonymous session
router.post("/", (_req: Request, res: Response) => {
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
router.post("/:id/answer", (req: Request, res: Response) => {
  const { id } = req.params;
  const { step, answer } = req.body as CheckInAnswer;

  const session = db.prepare("SELECT id FROM triage_sessions WHERE id = ?").get(id);
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  db.prepare(
    "INSERT INTO session_answers (session_id, step, answer) VALUES (?, ?, ?)"
  ).run(id, step, answer);

  res.json({ ok: true, step, answer });
});

// POST /api/session/:id/complete — finalise triage, optionally save contact info
router.post("/:id/complete", (req: Request, res: Response) => {
  const { id } = req.params;
  const { name, phone, address, notes, resultType, flags } = req.body as ContactInfo;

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
        name = ?, phone = ?, address = ?, notes = ?, flags = ?
    WHERE id = ?
  `).run(crisis_level, completed_at, name ?? null, phone ?? null, address ?? null, notes ?? null, flagsJson, id);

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
