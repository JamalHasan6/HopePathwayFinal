"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.initDb = initDb;
exports.createSession = createSession;
exports.getSessionById = getSessionById;
exports.listSessions = listSessions;
exports.insertAnswer = insertAnswer;
exports.getAnswers = getAnswers;
exports.patchSession = patchSession;
exports.upsertCrisisFromSignal = upsertCrisisFromSignal;
exports.getHumanMessages = getHumanMessages;
exports.insertHumanMessage = insertHumanMessage;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
let state = null;
function dbPath() {
    const dataDir = path_1.default.join(process.cwd(), "data");
    fs_1.default.mkdirSync(dataDir, { recursive: true });
    return path_1.default.join(dataDir, "hopepathways.json");
}
function load() {
    if (state)
        return state;
    const p = dbPath();
    if (!fs_1.default.existsSync(p)) {
        state = { sessions: [], answers: [], humanMessages: [], answerSeq: 1, humanSeq: 1 };
        return state;
    }
    state = JSON.parse(fs_1.default.readFileSync(p, "utf8"));
    return state;
}
function save() {
    fs_1.default.writeFileSync(dbPath(), JSON.stringify(load(), null, 2));
}
async function initDb() { load(); save(); }
function createSession(id, createdAt) {
    const s = load();
    s.sessions.push({ id, created_at: createdAt, crisis_level: "hub", status: "in_progress", completed_at: null, name: null, email: null, phone: null, address: null, wants_call: null, notes: null, flags: null });
    save();
}
function getSessionById(id) { return load().sessions.find((x) => x.id === id); }
function listSessions() { return [...load().sessions].sort((a, b) => b.created_at.localeCompare(a.created_at)); }
function insertAnswer(sessionId, step, answer) { const s = load(); s.answers.push({ id: s.answerSeq++, session_id: sessionId, step, answer }); save(); }
function getAnswers(sessionId) { return load().answers.filter(a => a.session_id === sessionId).sort((a, b) => a.step - b.step).map(({ step, answer }) => ({ step, answer })); }
function patchSession(id, patch) { const row = getSessionById(id); if (!row)
    return; Object.assign(row, patch); save(); }
function upsertCrisisFromSignal(id) { const row = getSessionById(id); if (!row)
    return; if (row.crisis_level !== "crisis") {
    row.crisis_level = "crisis";
    row.notes = row.notes ?? "Immediate crisis language detected during active chat.";
    save();
} }
function getHumanMessages(sessionId) { return load().humanMessages.filter(m => m.session_id === sessionId).sort((a, b) => a.id - b.id).map(({ id, sender, message, created_at }) => ({ id, sender, message, created_at })); }
function insertHumanMessage(sessionId, sender, message, createdAt) { const s = load(); const id = s.humanSeq++; s.humanMessages.push({ id, session_id: sessionId, sender, message, created_at: createdAt }); save(); return id; }
