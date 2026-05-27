import { Router, Request, Response } from "express";
import { getAnswers, getHumanMessages, getSessionById, insertHumanMessage, listSessions } from "../db";
import { io } from "../index";

const router = Router();

router.get("/sessions", async (_req: Request, res: Response) => {
  try {
    const result = listSessions();
    res.json(result);
  } catch (err) {
    console.error("[GET /api/admin/sessions]", err);
    res.json([]);
  }
});

router.get("/sessions/:id", async (req: Request, res: Response) => {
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
    console.error("[GET /api/admin/sessions/:id]", err);
    res.json({ error: "Session not found or database unavailable", answers: [] });
  }
});

router.get("/sessions/:id/human-messages", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const result = getHumanMessages(id);
    res.json(result);
  } catch (err) {
    console.error("[GET /api/admin/sessions/:id/human-messages]", err);
    res.status(500).json({ error: "Failed to fetch messages" });
  }
});

router.post("/sessions/:id/human-message", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { message } = req.body as { message: string };

    if (!message?.trim()) {
      res.status(400).json({ error: "message is required" });
      return;
    }

    const check = getSessionById(id);
    if (!check) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const created_at = new Date().toISOString();
    const msgId = insertHumanMessage(id, "admin", message.trim(), created_at);
    const msgPayload = { id: msgId, sessionId: id, sender: "admin", message: message.trim(), created_at };
    io.to(`session:${id}`).emit("human_message", msgPayload);

    res.json({ ok: true, ...msgPayload });
  } catch (err) {
    console.error("[POST /api/admin/sessions/:id/human-message]", err);
    res.status(500).json({ error: "Failed to send message" });
  }
});

export default router;
