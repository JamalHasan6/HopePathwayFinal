"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const aiTriage_1 = require("../services/aiTriage");
const router = (0, express_1.Router)();
/**
 * POST /api/triage
 *
 * Body: { entries: Array<{ question: string; answer: string }> }
 *
 * Returns a TriagePayload with AI-determined classification.
 * Falls back to rule-based logic if the AI API is unavailable.
 */
router.post("/", async (req, res) => {
    const { entries } = req.body;
    if (!Array.isArray(entries) || entries.length === 0) {
        res.status(400).json({ error: "entries array is required and must not be empty" });
        return;
    }
    // Validate each entry
    for (const e of entries) {
        if (typeof e.question !== "string" || typeof e.answer !== "string") {
            res.status(400).json({ error: "Each entry must have a string question and answer" });
            return;
        }
    }
    try {
        const triage = await (0, aiTriage_1.classifyWithAI)(entries);
        res.json(triage);
    }
    catch (err) {
        console.error("[/api/triage] Unexpected error:", err);
        res.status(500).json({ error: "Triage service unavailable" });
    }
});
exports.default = router;
