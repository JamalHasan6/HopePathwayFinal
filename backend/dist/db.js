"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getPool = getPool;
exports.initDb = initDb;
const mssql_1 = __importDefault(require("mssql"));
const config = {
    server: "hpathway.database.windows.net",
    database: "hpathway1",
    port: 1433,
    user: process.env.DB_USER || "hpathway",
    password: process.env.DB_PASSWORD,
    options: {
        encrypt: true,
        trustServerCertificate: false,
        connectTimeout: 30000,
    },
};
let pool = null;
async function getPool() {
    if (!pool || !pool.connected) {
        pool = await mssql_1.default.connect(config);
    }
    return pool;
}
async function initDb() {
    const p = await getPool();
    await p.request().query(`
    IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'triage_sessions')
    CREATE TABLE triage_sessions (
      id            NVARCHAR(36)   NOT NULL PRIMARY KEY,
      crisis_level  NVARCHAR(50)   NOT NULL DEFAULT 'hub',
      status        NVARCHAR(50)   NOT NULL DEFAULT 'in_progress',
      created_at    NVARCHAR(50)   NOT NULL,
      completed_at  NVARCHAR(50),
      name          NVARCHAR(255),
      phone         NVARCHAR(50),
      address       NVARCHAR(500),
      notes         NVARCHAR(MAX),
      flags         NVARCHAR(MAX)
    )
  `);
    await p.request().query(`
    IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'session_answers')
    CREATE TABLE session_answers (
      id          INT IDENTITY(1,1) PRIMARY KEY,
      session_id  NVARCHAR(36)  NOT NULL REFERENCES triage_sessions(id),
      step        INT           NOT NULL,
      answer      NVARCHAR(MAX) NOT NULL
    )
  `);
}
