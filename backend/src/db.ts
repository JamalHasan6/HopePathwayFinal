import Database, { Database as DB } from "better-sqlite3";
import path from "path";
import fs from "fs";

const dataDir = path.join(__dirname, "../../data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const db: DB = new Database(path.join(dataDir, "hopepathways.db"));

db.exec(`
  CREATE TABLE IF NOT EXISTS triage_sessions (
    id            TEXT PRIMARY KEY,
    crisis_level  TEXT NOT NULL DEFAULT 'hub',
    status        TEXT NOT NULL DEFAULT 'in_progress',
    created_at    TEXT NOT NULL,
    completed_at  TEXT,
    name          TEXT,
    email         TEXT,
    phone         TEXT,
    address       TEXT,
    wants_call    TEXT,
    notes         TEXT,
    flags         TEXT
  );

  CREATE TABLE IF NOT EXISTS session_answers (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id  TEXT NOT NULL REFERENCES triage_sessions(id),
    step        INTEGER NOT NULL,
    answer      TEXT NOT NULL
  );
`);

// Migrate existing DB: add flags column if it doesn't exist yet
try {
  db.exec("ALTER TABLE triage_sessions ADD COLUMN flags TEXT");
} catch {
  // Column already exists — safe to ignore
}

try {
  db.exec("ALTER TABLE triage_sessions ADD COLUMN wants_call TEXT");
} catch {
  // Column already exists — safe to ignore
}

try {
  db.exec("ALTER TABLE triage_sessions ADD COLUMN email TEXT");
} catch {
  // Column already exists — safe to ignore
}

export default db;
