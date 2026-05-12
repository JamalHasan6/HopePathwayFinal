import { Router, Request, Response } from "express";
import sql from "mssql";
import { getPool } from "../db";

const router = Router();

// GET /api/admin/sessions — all completed sessions, newest first
router.get("/sessions", async (_req: Request, res: Response) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .query("SELECT * FROM triage_sessions ORDER BY created_at DESC");
    res.json(result.recordset);
  } catch (err) {
    console.error("[GET /api/admin/sessions]", err);
    res.status(500).json({ error: "Failed to fetch sessions" });
  }
});

// GET /api/admin/sessions/:id — single session with full answer trail
router.get("/sessions/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const pool = await getPool();

    const sessionResult = await pool.request()
      .input("id", sql.NVarChar(36), id)
      .query("SELECT * FROM triage_sessions WHERE id = @id");

    if (sessionResult.recordset.length === 0) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const answersResult = await pool.request()
      .input("session_id", sql.NVarChar(36), id)
      .query("SELECT step, answer FROM session_answers WHERE session_id = @session_id ORDER BY step");

    res.json({ ...sessionResult.recordset[0], answers: answersResult.recordset });
  } catch (err) {
    console.error("[GET /api/admin/sessions/:id]", err);
    res.status(500).json({ error: "Failed to fetch session" });
  }
});

export default router;

