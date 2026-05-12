"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const mssql_1 = __importDefault(require("mssql"));
const db_1 = require("../db");
const router = (0, express_1.Router)();
// GET /api/admin/sessions — all completed sessions, newest first
router.get("/sessions", async (_req, res) => {
    try {
        const pool = await (0, db_1.getPool)();
        const result = await pool.request()
            .query("SELECT * FROM triage_sessions ORDER BY created_at DESC");
        res.json(result.recordset);
    }
    catch (err) {
        console.error("[GET /api/admin/sessions]", err);
        res.status(500).json({ error: "Failed to fetch sessions" });
    }
});
// GET /api/admin/sessions/:id — single session with full answer trail
router.get("/sessions/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const pool = await (0, db_1.getPool)();
        const sessionResult = await pool.request()
            .input("id", mssql_1.default.NVarChar(36), id)
            .query("SELECT * FROM triage_sessions WHERE id = @id");
        if (sessionResult.recordset.length === 0) {
            res.status(404).json({ error: "Session not found" });
            return;
        }
        const answersResult = await pool.request()
            .input("session_id", mssql_1.default.NVarChar(36), id)
            .query("SELECT step, answer FROM session_answers WHERE session_id = @session_id ORDER BY step");
        res.json({ ...sessionResult.recordset[0], answers: answersResult.recordset });
    }
    catch (err) {
        console.error("[GET /api/admin/sessions/:id]", err);
        res.status(500).json({ error: "Failed to fetch session" });
    }
});
exports.default = router;
