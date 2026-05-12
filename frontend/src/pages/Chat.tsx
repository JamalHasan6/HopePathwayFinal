import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import ChatBubble from "../components/ChatBubble";
import ProgressBar from "../components/ProgressBar";
import { CheckInAnswer, ResultType } from "../types";
import { apiUrl } from "../config";

type Classification = "self_guided" | "hub_referral" | "peer_support" | "crisis";

interface TriagePayload {
  classification: Classification;
  crisis: boolean;
  summary: string;
  recommended_resource: string;
  language_detected: string;
  flags: string[];
  ai_powered?: boolean;
}

interface NextQuestionPayload {
  question: string;
  shouldComplete: boolean;
}

const OPENING_MESSAGE =
  "Hi, I am really glad you are here. I am a support navigator with Hope Pathways from LMNSPN. How have you been feeling today, or what brought you here?";
const SESSION_STORAGE_KEY = "hp_session_id";

const MIN_CHECKIN_QUESTIONS = 3;
const MAX_CHECKIN_QUESTIONS = 6;

interface Message {
  text: string;
  role: "assistant" | "user";
}

function Chat() {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(0);
  const [totalSteps] = useState(MAX_CHECKIN_QUESTIONS);
  const [messages, setMessages] = useState<Message[]>([
    { text: OPENING_MESSAGE, role: "assistant" },
  ]);
  const [answers, setAnswers] = useState<CheckInAnswer[]>([]);
  const [draft, setDraft] = useState("");
  const [finished, setFinished] = useState(false);
  const [askedQuestions, setAskedQuestions] = useState<string[]>([OPENING_MESSAGE]);
  const [phase, setPhase] = useState<"checkin" | "details">("checkin");
  const [pendingTriage, setPendingTriage] = useState<TriagePayload | null>(null);
  const [pendingAnswers, setPendingAnswers] = useState<CheckInAnswer[]>([]);
  const [detailStep, setDetailStep] = useState(0);
  const [contactInfo, setContactInfo] = useState<{ name?: string; phone?: string; address?: string }>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const sessionIdRef = useRef<string | null>(null);

  // Restore existing chat session id if present so one chat maps to one backend session.
  useEffect(() => {
    const storedSessionId = localStorage.getItem(SESSION_STORAGE_KEY);
    if (storedSessionId) {
      sessionIdRef.current = storedSessionId;
    }
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function ensureSessionId(): Promise<string | null> {
    if (sessionIdRef.current) return sessionIdRef.current;

    try {
      const response = await fetch(apiUrl("/api/session"), { method: "POST" });
      const data = (await response.json()) as { sessionId?: string };
      if (!data.sessionId) return null;
      sessionIdRef.current = data.sessionId;
      localStorage.setItem(SESSION_STORAGE_KEY, data.sessionId);
      return data.sessionId;
    } catch {
      return null;
    }
  }

  async function handleSubmit(rawText: string) {
    const text = rawText.trim();
    if (!text || finished) return;

    if (phase === "details") {
      handleDetailSubmit(text);
      return;
    }

    const newAnswers = [...answers, { step: currentStep + 1, answer: text }];
    setAnswers(newAnswers);
    setMessages((prev) => [...prev, { text, role: "user" }]);
    setDraft("");

    // Persist answer to backend (fire-and-forget)
    const sessionId = await ensureSessionId();
    if (sessionId) {
      fetch(apiUrl(`/api/session/${sessionId}/answer`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: currentStep + 1, answer: text }),
      }).catch(() => {});
    }

    if (isCrisisText(text)) {
      const triage = buildCrisisTriage(newAnswers);
      const crisisMessage =
        "Thank you for telling me that. What you are feeling matters, and I want to make sure you get the right support right now. If you are in immediate danger, call 000 now. You can also call Lifeline on 13 11 14.";
      beginDetailsCollection(crisisMessage, triage, newAnswers);
      return;
    }

    const next = await fetchAINextQuestion(newAnswers, askedQuestions);
    if (next.shouldComplete || newAnswers.length >= MAX_CHECKIN_QUESTIONS) {
      const triage = await fetchAITriage(newAnswers, askedQuestions);
      const closingMessage = buildRecommendationMessage(triage.classification);
      beginDetailsCollection(closingMessage, triage, newAnswers);
      return;
    }

    setTimeout(() => {
      setCurrentStep(newAnswers.length);
      setAskedQuestions((prev) => [...prev, next.question]);
      setMessages((prev) => [...prev, { text: next.question, role: "assistant" }]);
    }, 300);
  }

  function handleRestart() {
    localStorage.removeItem("hp_answers");
    localStorage.removeItem("hp_resultType");
    localStorage.removeItem("hp_triage");
    localStorage.removeItem(SESSION_STORAGE_KEY);
    setCurrentStep(0);
    setDraft("");
    setFinished(false);
    setAnswers([]);
    setAskedQuestions([OPENING_MESSAGE]);
    setPhase("checkin");
    setPendingTriage(null);
    setPendingAnswers([]);
    setDetailStep(0);
    setContactInfo({});
    setMessages([{ text: OPENING_MESSAGE, role: "assistant" }]);

    sessionIdRef.current = null;
  }

  function beginDetailsCollection(message: string, triage: TriagePayload, finalAnswers: CheckInAnswer[]) {
    setPendingTriage(triage);
    setPendingAnswers(finalAnswers);
    setPhase("details");
    setDetailStep(0);
    setContactInfo({});

    const detailPrompt =
      "Before we finish, I can pass your details to support staff so they can follow up if needed. You can type 'skip' for any question. What name should we use?";

    setTimeout(() => {
      setMessages((prev) => [...prev, { text: `${message}\n\n${detailPrompt}`, role: "assistant" }]);
    }, 250);
  }

  function normalizeOptionalValue(value: string): string | undefined {
    const v = value.trim();
    if (!v) return undefined;
    if (["skip", "prefer not", "n/a", "na", "none"].includes(v.toLowerCase())) return undefined;
    return v;
  }

  function handleDetailSubmit(input: string) {
    const normalized = normalizeOptionalValue(input);
    let nextInfo = { ...contactInfo };
    let nextPrompt = "";

    if (detailStep === 0) {
      nextInfo = { ...nextInfo, name: normalized };
      setDetailStep(1);
      nextPrompt = "Thank you. What phone number can we use to contact you?";
    } else if (detailStep === 1) {
      nextInfo = { ...nextInfo, phone: normalized };
      setDetailStep(2);
      nextPrompt = "Thanks. What suburb or address are you in today?";
    } else {
      nextInfo = { ...nextInfo, address: normalized };
      if (!pendingTriage) return;
      setContactInfo(nextInfo);
      finalizeWithTriage(
        "Thank you. I have saved your details and your support pathway now.",
        pendingTriage,
        pendingAnswers,
        nextInfo
      );
      return;
    }

    setContactInfo(nextInfo);
    setMessages((prev) => [...prev, { text: nextPrompt, role: "assistant" }]);
  }

  function finalizeWithTriage(
    message: string,
    triage: TriagePayload,
    finalAnswers: CheckInAnswer[],
    details?: { name?: string; phone?: string; address?: string }
  ) {
    const triageBlock = `<TRIAGE>\n${JSON.stringify(triage, null, 2)}\n</TRIAGE>`;
    const assistantMessage = `${message}\n\n${triageBlock}`;
    setFinished(true);

    setTimeout(() => {
      setMessages((prev) => [...prev, { text: assistantMessage, role: "assistant" }]);
    }, 300);

    setTimeout(async () => {
      localStorage.setItem("hp_answers", JSON.stringify(finalAnswers));
      localStorage.setItem("hp_triage", JSON.stringify(triage));
      localStorage.setItem("hp_resultType", classificationToResultType(triage.classification));

      // Persist completed session to backend DB
      const sessionId = await ensureSessionId();
      if (sessionId) {
        try {
          await fetch(apiUrl(`/api/session/${sessionId}/complete`), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: details?.name,
              phone: details?.phone,
              address: details?.address,
              notes: triage.summary,
              resultType: classificationToResultType(triage.classification),
              flags: triage.flags,
            }),
          });
        } catch {
          // Backend unavailable — result page still works via localStorage
        }
      }

      localStorage.removeItem(SESSION_STORAGE_KEY);
      sessionIdRef.current = null;

      navigate("/result");
    }, 1600);
  }

  return (
    <div className="chat-wrapper">
      {/* Header */}
      <div className="chat-header">
        <div className="logo">🌿 Hope Pathways</div>
        <div className="chat-subtitle">Support navigator</div>
      </div>

      {/* Progress */}
      <ProgressBar currentStep={Math.min(currentStep, totalSteps - 1)} totalSteps={totalSteps} />

      {/* Messages */}
      <div className="chat-messages">
        {messages.map((msg, i) => (
          <ChatBubble key={i} text={msg.role === "assistant" ? stripTriageBlock(msg.text) : msg.text} role={msg.role} />
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Text input */}
      <div className="chat-footer">
        <input
          type="text"
          value={draft}
          disabled={finished}
          placeholder={finished ? "Check-in complete" : "Type your reply here..."}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleSubmit(draft);
            }
          }}
        />
        <button className="btn btn-accent btn-small" disabled={finished} onClick={() => handleSubmit(draft)}>
          Send
        </button>
      </div>

      {/* Restart */}
      <button className="restart-link" onClick={handleRestart}>
        ↻ Restart demo
      </button>
    </div>
  );
}

async function fetchAINextQuestion(
  answers: CheckInAnswer[],
  askedQuestions: string[]
): Promise<NextQuestionPayload> {
  try {
    const entries = answers.map((a, idx) => ({
      question: askedQuestions[idx] ?? `Question ${a.step}`,
      answer: a.answer,
    }));

    const res = await fetch(apiUrl("/api/triage/next-question"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entries,
        askedQuestions,
        minQuestions: MIN_CHECKIN_QUESTIONS,
        maxQuestions: MAX_CHECKIN_QUESTIONS,
      }),
    });

    if (!res.ok) throw new Error(`API returned ${res.status}`);
    const data = (await res.json()) as Partial<NextQuestionPayload>;
    if (typeof data.question !== "string") throw new Error("Missing next question");
    return {
      question: data.question,
      shouldComplete: !!data.shouldComplete,
    };
  } catch {
    const lastAnswer = answers.length > 0 ? answers[answers.length - 1].answer : "";
    return {
      question: buildNextPrompt(lastAnswer),
      shouldComplete: answers.length >= 4,
    };
  }
}

async function fetchAITriage(answers: CheckInAnswer[], askedQuestions: string[]): Promise<TriagePayload> {
  try {
    const entries = answers.map((a, idx) => ({
      question: askedQuestions[idx] ?? `Check-in question ${a.step}`,
      answer: a.answer,
    }));

    const res = await fetch(apiUrl("/api/triage"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entries }),
    });

    if (!res.ok) throw new Error(`API returned ${res.status}`);
    return (await res.json()) as TriagePayload;
  } catch {
    // API unavailable — fall back to client-side rule-based triage
    return buildTriage(answers);
  }
}

function buildNextPrompt(lastUserText: string): string {
  const reflection = buildReflection(lastUserText);
  const followUps = [
    "What has felt hardest for you in the last few days?",
    "When do these feelings hit you the most during the day?",
    "What support, if any, has helped even a little so far?",
    "Is there someone you trust that you can lean on right now?",
    "What would feeling a bit safer tonight look like for you?",
  ];

  const index = Math.floor(Math.random() * followUps.length);
  return `${reflection} ${followUps[index]}`;
}

function buildReflection(text: string): string {
  if (text.length < 12) {
    return "Thanks for sharing that with me.";
  }
  return "Thank you for sharing that, it sounds like this has been really hard.";
}

function isCrisisText(text: string): boolean {
  const lower = text.toLowerCase();
  const signals = [
    "suicide",
    "kill myself",
    "end it",
    "end my life",
    "self harm",
    "self-harm",
    "harm myself",
    "harm others",
    "immediate danger",
    "i can't go on",
    "i cant go on",
    "i want to end it",
    "i don't want to be here",
    "i dont want to be here",
  ];
  return signals.some((signal) => lower.includes(signal));
}

function buildTriage(answers: CheckInAnswer[]): TriagePayload {
  const transcript = answers.map((a) => a.answer).join(" ").toLowerCase();

  let classification: Classification = "hub_referral";

  if (isCrisisText(transcript)) {
    classification = "crisis";
  } else if (
    includesAny(transcript, ["community", "peer", "group", "connection", "not ready for clinic"])
  ) {
    classification = "peer_support";
  } else if (
    includesAny(transcript, ["information", "tips", "coping", "resources", "just want info", "self help"]) &&
    !includesAny(transcript, ["struggling", "not coping", "hard", "overwhelmed"])
  ) {
    classification = "self_guided";
  }

  const flags = deriveFlags(transcript);
  const language = detectLanguage(answers.map((a) => a.answer).join(" "));
  const summary = buildSummary(answers, classification);

  return {
    classification,
    crisis: classification === "crisis",
    summary,
    recommended_resource: recommendedResource(classification),
    language_detected: language,
    flags,
  };
}

function buildCrisisTriage(answers: CheckInAnswer[]): TriagePayload {
  return {
    classification: "crisis",
    crisis: true,
    summary:
      "The person shared language indicating immediate safety risk, including possible suicidal or self-harm intent. They need urgent crisis support and immediate safety planning now.",
    recommended_resource: "Lifeline 13 11 14 / Emergency 000",
    language_detected: detectLanguage(answers.map((a) => a.answer).join(" ")),
    flags: deriveFlags(answers.map((a) => a.answer).join(" ")),
  };
}

function buildSummary(answers: CheckInAnswer[], classification: Classification): string {
  const keyPoints = answers.slice(0, 3).map((a) => a.answer).join(" | ");
  if (classification === "self_guided") {
    return `Person reports mild to moderate stress and is primarily seeking practical information and coping supports. Main themes shared: ${keyPoints}. No immediate safety indicators were disclosed in this check-in.`;
  }
  if (classification === "peer_support") {
    return `Person is experiencing distress and appears to value connection-based support with others who understand lived experience. Main themes shared: ${keyPoints}. No immediate safety risk language was disclosed.`;
  }
  if (classification === "crisis") {
    return "Person disclosed high-risk language suggestive of immediate safety concerns. Urgent crisis support and emergency escalation are recommended without delay.";
  }
  return `Person appears to be struggling to cope and would likely benefit from a warm, in-person, low-barrier service. Main themes shared: ${keyPoints}. A hub-based referral is recommended as the next step.`;
}

function deriveFlags(transcript: string): string[] {
  const flags: string[] = [];
  if (includesAny(transcript, ["first time", "never spoken", "not before", "new to this"])) {
    flags.push("first_time_seeker");
  }
  if (includesAny(transcript, ["alone", "no one", "isolated", "by myself"])) {
    flags.push("social_isolation");
  }
  if (includesAny(transcript, ["emergency", "ed", "hospital", "psych ward", "presented"])) {
    flags.push("previous_ed_presentation");
  }
  if (includesAny(transcript, ["interpreter", "migrant", "refugee", "english is not my first language"])) {
    flags.push("cald_background");
  }
  return flags;
}

function detectLanguage(text: string): string {
  if (/[\u0600-\u06FF]/.test(text)) return "ar";
  if (/[\u4E00-\u9FFF]/.test(text)) return "zh";
  if (/[\u0102\u0103\u00C2\u00E2\u0110\u0111\u00CA\u00EA\u00D4\u00F4\u01A0\u01A1\u01AF\u01B0]/.test(text)) return "vi";
  return "en";
}

function includesAny(text: string, keywords: string[]): boolean {
  return keywords.some((word) => text.includes(word));
}

function recommendedResource(classification: Classification): string {
  if (classification === "crisis") return "Lifeline 13 11 14 / Emergency 000";
  if (classification === "peer_support") return "SANE Forums";
  if (classification === "self_guided") return "Beyond Blue";
  return "Hope Pathways Health and Wellbeing Hub";
}

function buildRecommendationMessage(classification: Classification): string {
  if (classification === "self_guided") {
    return "Thank you for sharing this with me. A gentle self-guided start could help, and Beyond Blue has practical tools at beyondblue.org.au. If things feel heavier later, we can still connect you with the Hope Pathways Hub in Newcastle CBD.";
  }
  if (classification === "peer_support") {
    return "Thank you for opening up with me. Connection support may be a good next step, and SANE Forums at sane.org can offer lived-experience community. You can also drop in at the Hope Pathways Hub in Newcastle CBD, free with no appointment needed.";
  }
  return "Thank you for sharing so honestly. The Hope Pathways Health and Wellbeing Hub sounds like a strong next step, and it is free walk-in support in Newcastle CBD (Mon-Fri 9am-8pm, Sat 10am-4pm). If your safety changes at any point, call Lifeline on 13 11 14.";
}

function classificationToResultType(classification: Classification): ResultType {
  if (classification === "crisis") return "crisis";
  if (classification === "peer_support") return "peer";
  if (classification === "self_guided") return "info";
  return "hub";
}

function stripTriageBlock(text: string): string {
  return text.replace(/\n\n<TRIAGE>[\s\S]*<\/TRIAGE>/g, "");
}

export default Chat;
