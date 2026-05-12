import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import ChatBubble from "../components/ChatBubble";
import ProgressBar from "../components/ProgressBar";
import { CheckInAnswer, ResultType } from "../types";
import API from "../config/api";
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

type QuestionId = "opening" | "hardest" | "support" | "previous_support";

const OPENING_MESSAGE =
  "Hi, I am really glad you are here. I am a support navigator with Hope Pathways from LMNSPN. How have you been feeling today, or what brought you here?";

const QUESTION_FLOW: QuestionId[] = ["opening", "hardest", "support", "previous_support"];

const QUICK_REPLIES: Record<QuestionId, string[]> = {
  opening: ["I feel overwhelmed", "I am not coping well", "I need support", "I want information"],
  hardest: ["A few days", "A few weeks", "A few months", "I am not sure"],
  support: ["Yes, someone is with me", "I have one person", "Not really", "I am alone"],
  previous_support: ["First time", "GP or counsellor before", "Emergency before", "Peer support before"],
};

interface Message {
  text: string;
  role: "assistant" | "user";
}

function Chat() {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(0);
  const [totalSteps, setTotalSteps] = useState(4);
  const [messages, setMessages] = useState<Message[]>([
    { text: OPENING_MESSAGE, role: "assistant" },
  ]);
  const [answers, setAnswers] = useState<CheckInAnswer[]>([]);
  const [draft, setDraft] = useState("");
  const [showOptions, setShowOptions] = useState(true);
  const [finished, setFinished] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const sessionIdRef = useRef<string | null>(null);

  // Create a session in the backend as soon as the chat loads
  useEffect(() => {
    // Guard: only create if we don't already have a session
    if (sessionIdRef.current) return;
    const controller = new AbortController();
    fetch(`${API.endpoints.session}`, { method: "POST", signal: controller.signal })
      .then((r) => r.json())
      .then((data) => { sessionIdRef.current = data.sessionId; })
      .catch(() => { /* backend unavailable — continue without persistence */ });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function handleSubmit(rawText: string) {
    const text = rawText.trim();
    if (!text || finished) return;

    const newAnswers = [...answers, { step: currentStep + 1, answer: text }];
    setAnswers(newAnswers);
    setMessages((prev) => [...prev, { text, role: "user" }]);
    setDraft("");
    setShowOptions(false);

    // Persist answer to backend (fire-and-forget)
    if (sessionIdRef.current) {
      fetch(`${API.endpoints.session}/${sessionIdRef.current}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: currentStep + 1, answer: text }),
      }).catch(() => {});
    }

    if (isCrisisText(text)) {
      const triage = buildCrisisTriage(newAnswers);
      const crisisMessage =
        "Thank you for telling me that. What you are feeling matters, and I want to make sure you get the right support right now. If you are in immediate danger, call 000 now. You can also call Lifeline on 13 11 14.";
      finalizeWithTriage(crisisMessage, triage, newAnswers);
      return;
    }

    const userSeemsDistressed = currentStep <= 1 && isDistressedText(text);
    const isOnSupportQuestion = QUESTION_FLOW[currentStep] === "support";
    const nextStep = currentStep + 1;

    if (isOnSupportQuestion && userSeemsDistressed) {
      setTotalSteps(3);
    }

    const shouldSkipSupportQuestion = userSeemsDistressed && nextStep === 2;
    const effectiveNextStep = shouldSkipSupportQuestion ? 3 : nextStep;

    if (effectiveNextStep < QUESTION_FLOW.length) {
      const nextPrompt = buildNextPrompt(QUESTION_FLOW[effectiveNextStep], text);
      setTimeout(() => {
        setCurrentStep(effectiveNextStep);
        setMessages((prev) => [...prev, { text: nextPrompt, role: "assistant" }]);
        setShowOptions(true);
      }, 350);
      return;
    }

    const triage = await fetchAITriage(newAnswers);
    const closingMessage = buildRecommendationMessage(triage.classification);
    finalizeWithTriage(closingMessage, triage, newAnswers);
  }

  function handleRestart() {
    localStorage.removeItem("hp_answers");
    localStorage.removeItem("hp_resultType");
    localStorage.removeItem("hp_triage");
    setCurrentStep(0);
    setTotalSteps(4);
    setDraft("");
    setFinished(false);
    setAnswers([]);
    setMessages([{ text: OPENING_MESSAGE, role: "assistant" }]);
    setShowOptions(true);

    // Create a fresh session in the backend
    sessionIdRef.current = null;
    fetch(`${API.endpoints.session}`, { method: "POST" })
      .then((r) => r.json())
      .then((data) => { sessionIdRef.current = data.sessionId; })
      .catch(() => {});
  }

  function finalizeWithTriage(message: string, triage: TriagePayload, finalAnswers: CheckInAnswer[]) {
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
      if (sessionIdRef.current) {
        try {
          await fetch(`${API.endpoints.session}/${sessionIdRef.current}/complete`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              notes: triage.summary,
              resultType: classificationToResultType(triage.classification),
              flags: triage.flags,
            }),
          });
        } catch {
          // Backend unavailable — result page still works via localStorage
        }
      }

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

      {/* Options */}
      {showOptions && !finished && (
        <div className="chat-options">
          {QUICK_REPLIES[QUESTION_FLOW[currentStep]]?.map((option) => (
            <button
              key={option}
              className="option-btn"
              onClick={() => handleSubmit(option)}
            >
              {option}
            </button>
          ))}
        </div>
      )}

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

const QUESTION_LABELS: Record<QuestionId, string> = {
  opening: "How have you been feeling today, or what brought you here?",
  hardest: "How long has this been feeling this heavy, and what has been the hardest part lately?",
  support: "Do you have anyone around you right now who feels safe to lean on?",
  previous_support: "Have you used any mental health support before, and what was that like for you?",
};

async function fetchAITriage(answers: CheckInAnswer[]): Promise<TriagePayload> {
  try {
    const entries = answers.map((a) => ({
      question: QUESTION_LABELS[QUESTION_FLOW[a.step - 1]] ?? `Question ${a.step}`,
      answer: a.answer,
    }));

    const res = await fetch(`${API.endpoints.triage}`, {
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

function buildNextPrompt(question: QuestionId, lastUserText: string): string {
  const reflection = buildReflection(lastUserText);
  if (question === "hardest") {
    return `${reflection} How long has this been feeling this heavy, and what has been the hardest part lately?`;
  }
  if (question === "support") {
    return `${reflection} Do you have anyone around you right now who feels safe to lean on?`;
  }
  return `${reflection} Have you used any mental health support before, and what was that like for you?`;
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

function isDistressedText(text: string): boolean {
  const lower = text.toLowerCase();
  const signals = ["overwhelmed", "not coping", "panic", "hopeless", "breaking down", "exhausted"];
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
