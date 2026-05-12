import { Router, Request, Response } from "express";
import { CheckInAnswer, CheckInSession, ResultType, TriageResult } from "../types";
import { randomUUID } from "crypto";

const router = Router();

// In-memory session store (replace with DB in production)
const sessions: Map<string, CheckInSession> = new Map();

/**
 * POST /api/session
 * Create a new anonymous check-in session
 */
router.post("/", (_req: Request, res: Response) => {
  const session: CheckInSession = {
    id: randomUUID(),
    answers: [],
    resultType: "hub",
    createdAt: new Date().toISOString(),
  };
  sessions.set(session.id, session);
  res.status(201).json({ sessionId: session.id });
});

/**
 * POST /api/session/:id/answer
 * Submit an answer for a step
 */
router.post("/:id/answer", (req: Request, res: Response) => {
  const { id } = req.params;
  const { step, answer } = req.body as CheckInAnswer;

  const session = sessions.get(id);
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  session.answers.push({ step, answer });
  sessions.set(id, session);

  res.json({ ok: true, step, answer });
});

/**
 * POST /api/session/:id/complete
 * Finalize the session and return the triage result
 */
router.post("/:id/complete", (req: Request, res: Response) => {
  const { id } = req.params;
  const session = sessions.get(id);

  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const resultType = determineResult(session.answers);
  session.resultType = resultType;
  sessions.set(id, session);

  // FUTURE: If resultType === "crisis", trigger staff alert via WebSocket/push
  // FUTURE: Send SMS/WhatsApp confirmation to user if they opted in
  // FUTURE: Log to analytics for anonymized reporting

  const result: TriageResult = { resultType, sessionId: id };
  res.json(result);
});

/**
 * GET /api/session/:id
 * Retrieve session data (for result page)
 */
router.get("/:id", (req: Request, res: Response) => {
  const { id } = req.params;
  const session = sessions.get(id);

  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  res.json(session);
});

/**
 * Determine the result pathway from answers
 */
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
