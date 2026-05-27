import fs from "fs";
import path from "path";

export type SessionRow = {
  id: string;
  crisis_level: string;
  status: string;
  created_at: string;
  completed_at: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  wants_call: string | null;
  notes: string | null;
  flags: string | null;
};

type AnswerRow = { id: number; session_id: string; step: number; answer: string };
type HumanRow = { id: number; session_id: string; sender: string; message: string; created_at: string };
type DbState = { sessions: SessionRow[]; answers: AnswerRow[]; humanMessages: HumanRow[]; answerSeq: number; humanSeq: number };

let state: DbState | null = null;

function dbPath(): string {
  const dataDir = path.join(process.cwd(), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  return path.join(dataDir, "hopepathways.json");
}

function load(): DbState {
  if (state) return state;
  const p = dbPath();
  if (!fs.existsSync(p)) {
    state = { sessions: [], answers: [], humanMessages: [], answerSeq: 1, humanSeq: 1 };
    return state;
  }
  state = JSON.parse(fs.readFileSync(p, "utf8")) as DbState;
  return state;
}

function save(): void {
  fs.writeFileSync(dbPath(), JSON.stringify(load(), null, 2));
}

export async function initDb(): Promise<void> { load(); save(); }

export function createSession(id: string, createdAt: string): void {
  const s = load();
  s.sessions.push({ id, created_at: createdAt, crisis_level: "hub", status: "in_progress", completed_at: null, name: null, email: null, phone: null, address: null, wants_call: null, notes: null, flags: null });
  save();
}
export function getSessionById(id: string): SessionRow | undefined { return load().sessions.find((x) => x.id === id); }
export function listSessions(): SessionRow[] { return [...load().sessions].sort((a,b)=>b.created_at.localeCompare(a.created_at)); }
export function insertAnswer(sessionId: string, step: number, answer: string): void { const s=load(); s.answers.push({id:s.answerSeq++, session_id:sessionId, step, answer}); save(); }
export function getAnswers(sessionId: string): Array<{ step: number; answer: string }> { return load().answers.filter(a=>a.session_id===sessionId).sort((a,b)=>a.step-b.step).map(({step,answer})=>({step,answer})); }
export function patchSession(id: string, patch: Partial<SessionRow>): void { const row=getSessionById(id); if(!row) return; Object.assign(row, patch); save(); }
export function upsertCrisisFromSignal(id: string): void { const row=getSessionById(id); if(!row) return; if(row.crisis_level!=="crisis"){ row.crisis_level="crisis"; row.notes=row.notes ?? "Immediate crisis language detected during active chat."; save(); } }
export function getHumanMessages(sessionId: string): Array<{ id: number; sender: string; message: string; created_at: string }> { return load().humanMessages.filter(m=>m.session_id===sessionId).sort((a,b)=>a.id-b.id).map(({id,sender,message,created_at})=>({id,sender,message,created_at})); }
export function insertHumanMessage(sessionId: string, sender: string, message: string, createdAt: string): number { const s=load(); const id=s.humanSeq++; s.humanMessages.push({id,session_id:sessionId,sender,message,created_at:createdAt}); save(); return id; }
