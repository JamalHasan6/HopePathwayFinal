"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.classifyWithAI = classifyWithAI;
const openai_1 = __importDefault(require("openai"));
// ─── Rule-based fallback ──────────────────────────────────────────────────────
const CRISIS_SIGNALS = [
    "suicide", "kill myself", "end it", "end my life", "self harm", "self-harm",
    "harm myself", "harm others", "immediate danger", "i can't go on", "i cant go on",
    "i want to end it", "i don't want to be here", "i dont want to be here",
    "want to die", "no point living", "not worth living",
];
function hasCrisisSignal(text) {
    const lower = text.toLowerCase();
    return CRISIS_SIGNALS.some((s) => lower.includes(s));
}
function ruleBasedClassify(transcript) {
    if (hasCrisisSignal(transcript))
        return "crisis";
    const lower = transcript.toLowerCase();
    if (/community|peer|group|connection|lived experience|not ready for clinic/.test(lower))
        return "peer_support";
    if (/information|tips|coping|resources|just want info|self help/.test(lower) &&
        !/struggling|not coping|overwhelmed|exhausted|hopeless/.test(lower))
        return "self_guided";
    return "hub_referral";
}
function ruleBasedFlags(transcript) {
    const flags = [];
    const lower = transcript.toLowerCase();
    if (/first time|never spoken|not before|new to this/.test(lower))
        flags.push("first_time_seeker");
    if (/alone|no one|isolated|by myself/.test(lower))
        flags.push("social_isolation");
    if (/emergency|hospital|ed |ambulance/.test(lower))
        flags.push("previous_ed_presentation");
    return flags;
}
function ruleBasedResource(c) {
    if (c === "crisis")
        return "Lifeline 13 11 14 / Emergency 000";
    if (c === "peer_support")
        return "SANE Forums — sane.org";
    if (c === "self_guided")
        return "Beyond Blue — beyondblue.org.au";
    return "Hope Pathways Health & Wellbeing Hub (Mon-Fri 9am-8pm, Sat 10am-4pm, Newcastle NSW)";
}
function fallbackTriage(entries) {
    const transcript = entries.map((e) => e.answer).join(" ");
    const classification = ruleBasedClassify(transcript);
    return {
        classification,
        crisis: classification === "crisis",
        summary: `Person completed a ${entries.length}-step guided check-in. Key responses: ${entries.slice(0, 3).map((e) => e.answer).join(" | ")}.`,
        recommended_resource: ruleBasedResource(classification),
        language_detected: "en",
        flags: ruleBasedFlags(transcript),
        ai_powered: false,
    };
}
// ─── AI-powered triage ────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `You are a clinical triage assistant for Hope Pathways, a mental health navigation service in Newcastle, NSW, Australia (Lake Macquarie Newcastle Suicide Prevention Network).

Your role is to analyse a brief guided check-in conversation and produce a structured triage classification in JSON format.

CLASSIFICATION RULES (choose exactly one):
- "crisis": Any mention of suicidal ideation, self-harm, wanting to die, ending one's life, immediate danger, or not wanting to be here. This is HIGHEST PRIORITY — escalate immediately.
- "peer_support": Person wants community, connection, lived experience, peer-based support, or explicitly says they are not ready for a clinical setting.
- "self_guided": Mild stress, seeking information, coping tips, psychoeducation, no risk indicators and NOT struggling significantly.
- "hub_referral": DEFAULT for moderate distress, wanting to talk to someone, struggling to cope, no acute crisis, no clear peer preference. Use this when in doubt.

AVAILABLE RESOURCES:
- Hope Pathways Health & Wellbeing Hub: Walk-in, free, Mon-Fri 9am-8pm, Sat 10am-4pm, Newcastle NSW
- Lifeline: 13 11 14 (24/7)
- Emergency: 000
- SANE Forums: sane.org
- Beyond Blue: beyondblue.org.au

FLAGS TO DETECT (include all that apply):
- first_time_seeker: first time seeking mental health help
- social_isolation: mentions being alone, having no one, isolated
- previous_ed_presentation: mentions hospital emergency department
- cald_background: non-English language detected or mentions cultural/language barriers

LANGUAGE DETECTION: Return "en" for English, "ar" for Arabic, "zh" for Chinese, "vi" for Vietnamese. Default "en".

CRITICAL: If there is ANY doubt about safety, classify as "crisis".

Respond ONLY with valid JSON matching this exact schema:
{
  "classification": "self_guided" | "hub_referral" | "peer_support" | "crisis",
  "crisis": boolean,
  "summary": "2-3 sentences written for a clinician summarising the person's presentation and recommended action",
  "recommended_resource": "specific resource name and contact details",
  "language_detected": "en",
  "flags": ["flag1", "flag2"]
}`;
async function classifyWithAI(entries) {
    const token = process.env.GITHUB_TOKEN || process.env.OPENAI_API_KEY;
    if (!token) {
        console.warn("[aiTriage] No API key set — using rule-based fallback");
        return fallbackTriage(entries);
    }
    // Use GitHub Models endpoint (or standard OpenAI if OPENAI_API_KEY is set)
    const isGitHubModels = !!process.env.GITHUB_TOKEN && !process.env.OPENAI_API_KEY;
    const client = new openai_1.default({
        baseURL: isGitHubModels ? "https://models.inference.ai.azure.com" : undefined,
        apiKey: token,
    });
    const conversationText = entries
        .map((e, i) => `Q${i + 1}: ${e.question}\nA${i + 1}: ${e.answer}`)
        .join("\n\n");
    const userMessage = `Please triage this mental health check-in conversation:\n\n${conversationText}`;
    try {
        const response = await client.chat.completions.create({
            model: isGitHubModels ? "gpt-4o-mini" : "gpt-4o-mini",
            messages: [
                { role: "system", content: SYSTEM_PROMPT },
                { role: "user", content: userMessage },
            ],
            temperature: 0.1, // low temperature for consistent clinical output
            max_tokens: 500,
            response_format: { type: "json_object" },
        });
        const raw = response.choices[0]?.message?.content;
        if (!raw)
            throw new Error("Empty response from AI");
        const parsed = JSON.parse(raw);
        // Validate required fields
        const validClassifications = ["self_guided", "hub_referral", "peer_support", "crisis"];
        if (!parsed.classification || !validClassifications.includes(parsed.classification)) {
            throw new Error(`Invalid classification: ${parsed.classification}`);
        }
        // Safety override: if transcript has crisis signals, always classify as crisis
        const transcript = entries.map((e) => e.answer).join(" ");
        if (hasCrisisSignal(transcript) && parsed.classification !== "crisis") {
            console.warn("[aiTriage] AI missed crisis signal — overriding to crisis");
            parsed.classification = "crisis";
            parsed.crisis = true;
        }
        return {
            classification: parsed.classification,
            crisis: parsed.crisis ?? parsed.classification === "crisis",
            summary: parsed.summary ?? "Check-in completed.",
            recommended_resource: parsed.recommended_resource ?? ruleBasedResource(parsed.classification),
            language_detected: parsed.language_detected ?? "en",
            flags: Array.isArray(parsed.flags) ? parsed.flags : [],
            ai_powered: true,
        };
    }
    catch (err) {
        console.error("[aiTriage] AI call failed, falling back to rules:", err);
        return fallbackTriage(entries);
    }
}
