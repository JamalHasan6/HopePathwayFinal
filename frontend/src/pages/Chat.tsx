import { useState, useRef, useEffect } from "react";
import ChatBubble from "../components/ChatBubble";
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

interface Message {
  text: string;
  role: "assistant" | "user";
}

function Chat() {
  const [currentStep, setCurrentStep] = useState(0);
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
  const [contactInfo, setContactInfo] = useState<{ name?: string; email?: string; phone?: string; address?: string; wantsCall?: string }>({});
  const [askAddressInDetails, setAskAddressInDetails] = useState(true);
  const [detailsForCrisis, setDetailsForCrisis] = useState(false);
  const [endingChat, setEndingChat] = useState(false);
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
      setMessages((prev) => [...prev, { text, role: "user" }]);
      setDraft("");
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

    // If crisis language appears, immediately move to details intake.
    if (isCrisisText(text)) {
      const triage = await fetchAITriage(newAnswers, askedQuestions);
      beginDetailsCollection(
        "Thank you for trusting me with that. If it is okay with you, I would like to ask a couple of contact details so our team can support you quickly.",
        triage,
        newAnswers,
        true
      );
      return;
    }

    const next = await fetchAINextQuestion(newAnswers, askedQuestions);
    const fallbackQuestion = buildNextPrompt(text);
    const nextQuestion = next.question.trim() || fallbackQuestion;
    const assistantText = next.shouldComplete
      ? `${nextQuestion} When you are ready, use End Chat to finish and share your contact details.`
      : nextQuestion;

    setTimeout(() => {
      setCurrentStep(newAnswers.length);
      setAskedQuestions((prev) => [...prev, nextQuestion]);
      setMessages((prev) => [...prev, { text: assistantText, role: "assistant" }]);
    }, 300);
  }

  async function handleEndChat() {
    if (finished || phase !== "checkin" || endingChat) return;
    if (answers.length === 0) {
      setMessages((prev) => [
        ...prev,
        { text: "I can end the chat once you share at least one message so I can understand how to support you.", role: "assistant" },
      ]);
      return;
    }

    setEndingChat(true);
    const triage = await fetchAITriage(answers, askedQuestions);
    beginDetailsCollection(
      "Thank you for sharing with me today. Before we finish, could I take a few contact details so we can follow up and support you properly?",
      triage,
      answers,
      false
    );
    setEndingChat(false);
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

  function beginDetailsCollection(
    message: string,
    triage: TriagePayload,
    finalAnswers: CheckInAnswer[],
    crisisTriggered: boolean
  ) {
    setPendingTriage(triage);
    setPendingAnswers(finalAnswers);
    setPhase("details");
    setDetailStep(0);
    setContactInfo({});
    const crisisDetails = crisisTriggered || triage.classification === "crisis";
    setDetailsForCrisis(crisisDetails);

    const shouldAskAddress = needsAddress(finalAnswers, triage);
    setAskAddressInDetails(shouldAskAddress);

    const supportLinks =
      "Online support right now: Lifeline 13 11 14 and chat at lifeline.org.au, Beyond Blue at beyondblue.org.au, and SANE Forums at sane.org.";

    const detailPrompt = crisisDetails
      ? `${supportLinks} If any question feels uncomfortable, you can type 'skip'. What name would you like us to use?`
      : "If any question feels uncomfortable, you can type 'skip'. What name would you like us to use?";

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
      nextPrompt = "Thank you. Could we also have an email in case we lose contact?";
    } else if (detailStep === 1) {
      nextInfo = { ...nextInfo, email: normalized };
      setDetailStep(2);
      nextPrompt = "Thanks. What phone number can we use to contact you?";
    } else if (detailStep === 2) {
      nextInfo = { ...nextInfo, phone: normalized };
      if (askAddressInDetails) {
        setDetailStep(3);
        nextPrompt = "Thanks. What suburb or address are you in today?";
      } else {
        setDetailStep(4);
        nextPrompt = detailsForCrisis
          ? "Would you like us to connect you on a call now with emergency services (000), Lifeline, or Hope Pathways support?"
          : "Would you like one of our support workers to call you? (yes/no)";
      }
    } else if (detailStep === 3) {
      nextInfo = { ...nextInfo, address: normalized };
      setDetailStep(4);
      nextPrompt = detailsForCrisis
        ? "Would you like us to connect you on a call now with emergency services (000), Lifeline, or Hope Pathways support?"
        : "Would you like one of our support workers to call you? (yes/no)";
    } else {
      nextInfo = { ...nextInfo, wantsCall: normalized };
      if (!pendingTriage) return;
      setContactInfo(nextInfo);
      finalizeWithTriage(
        detailsForCrisis
          ? "Thank you. I have saved your details and flagged your request so support staff can follow up urgently."
          : "Thank you. I have saved your details and your support pathway now.",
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
    details?: { name?: string; email?: string; phone?: string; address?: string; wantsCall?: string }
  ) {
    const triageBlock = `<TRIAGE>\n${JSON.stringify(triage, null, 2)}\n</TRIAGE>`;
    const assistantMessage = `${message}\n\n${triageBlock}`;

    setTimeout(() => {
      setMessages((prev) => [...prev, { text: assistantMessage, role: "assistant" }]);
    }, 300);

    setTimeout(async () => {
      localStorage.setItem("hp_answers", JSON.stringify(finalAnswers));
      localStorage.setItem("hp_triage", JSON.stringify(triage));
      localStorage.setItem("hp_resultType", classificationToResultType(triage.classification));

      // Save contact details while keeping the chat active.
      const sessionId = await ensureSessionId();
      if (sessionId) {
        try {
          await fetch(apiUrl(`/api/session/${sessionId}/details`), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: details?.name,
              email: details?.email,
              phone: details?.phone,
              address: details?.address,
              wantsCall: details?.wantsCall,
              notes: triage.summary,
              flags: triage.flags,
            }),
          });
        } catch {
          // Backend unavailable — continue chat without persistence
        }
      }

      setPhase("checkin");
      setPendingTriage(null);
      setPendingAnswers([]);
      setDetailStep(0);
      setContactInfo({});
      setMessages((prev) => [
        ...prev,
        {
          text: "Thanks, I have saved those details. We can keep chatting if you want to share more.",
          role: "assistant",
        },
      ]);
    }, 1600);
  }

  return (
    <div className="chat-wrapper">
      {/* Header */}
      <div className="chat-header">
        <div className="logo">🌿 Hope Pathways</div>
        <div className="chat-subtitle">Support navigator</div>
      </div>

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

      {phase === "checkin" && !finished && (
        <button className="btn btn-secondary btn-small" onClick={handleEndChat} disabled={endingChat}>
          {endingChat ? "Ending..." : "End Chat"}
        </button>
      )}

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

function needsAddress(answers: CheckInAnswer[], triage: TriagePayload): boolean {
  const transcript = answers.map((a) => a.answer).join(" ").toLowerCase();
  if (triage.classification === "crisis") return true;
  return includesAny(transcript, [
    "immediate danger",
    "unsafe at home",
    "where i am",
    "alone at home",
    "domestic violence",
    "can someone come",
  ]);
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
