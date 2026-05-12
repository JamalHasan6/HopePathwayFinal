import { Router, Request, Response } from "express";
import db from "../db";

const router = Router();

// GET /api/admin/sessions — all completed sessions, newest first
router.get("/sessions", (_req: Request, res: Response) => {
  const sessions = db
    .prepare("SELECT * FROM triage_sessions ORDER BY created_at DESC")
    .all();
  res.json(sessions);
});

// GET /api/admin/sessions/:id — single session with full answer trail
router.get("/sessions/:id", (req: Request, res: Response) => {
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

export default router;
