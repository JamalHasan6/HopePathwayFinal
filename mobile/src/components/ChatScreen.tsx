import React, { useRef, useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { ChatMessage, TriageResult, CheckInAnswer, Classification } from "../types";
import { COLORS, API_BASE_URL, INITIAL_MESSAGE, MIN_CHECKIN_QUESTIONS, MAX_CHECKIN_QUESTIONS } from "../constants";
import ChatBubble from "./ChatBubble";
import SupportCard from "./SupportCard";
import CrisisCard from "./CrisisCard";

interface ChatScreenProps {
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  triage: TriageResult | null;
  setTriage: React.Dispatch<React.SetStateAction<TriageResult | null>>;
  loading: boolean;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  onRestart: () => void;
  onBack?: () => void;
  onHome?: () => void;
}

export default function ChatScreen({
  messages,
  setMessages,
  triage,
  setTriage,
  loading,
  setLoading,
  onRestart,
  onBack,
  onHome,
}: ChatScreenProps) {
  const [input, setInput] = useState("");
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState<CheckInAnswer[]>([]);
  const [askedQuestions, setAskedQuestions] = useState<string[]>([INITIAL_MESSAGE]);
  const [finished, setFinished] = useState(false);
  const [showCrisis, setShowCrisis] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [phase, setPhase] = useState<"checkin" | "details">("checkin");
  const [detailStep, setDetailStep] = useState(0);
  const [contactInfo, setContactInfo] = useState<{ name?: string; phone?: string; address?: string }>({});
  const [pendingTriage, setPendingTriage] = useState<TriageResult | null>(null);
  const [pendingAnswers, setPendingAnswers] = useState<CheckInAnswer[]>([]);
  const flatListRef = useRef<FlatList>(null);

  // Create session on mount
  useEffect(() => {
    fetch(`${API_BASE_URL}/api/session`, { method: "POST" })
      .then((r) => r.json())
      .then((data) => setSessionId(data.sessionId))
      .catch(() => {});
  }, []);

  // Add the opening message
  useEffect(() => {
    if (messages.length === 0) {
      setMessages([
        { id: "1", sender: "assistant", text: INITIAL_MESSAGE, timestamp: Date.now() },
      ]);
    }
  }, []);

  const addAssistantMessage = (text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: (Date.now() + Math.random()).toString(),
        sender: "assistant",
        text: stripTriageBlock(text),
        timestamp: Date.now(),
      },
    ]);
  };

  const handleSubmit = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || loading || finished) return;

    // Handle details collection phase
    if (phase === "details") {
      handleDetailSubmit(text);
      return;
    }

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: "user",
      text,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");

    const newAnswers = [...answers, { step: currentStep + 1, answer: text }];
    setAnswers(newAnswers);

    // Persist answer to backend
    if (sessionId) {
      fetch(`${API_BASE_URL}/api/session/${sessionId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: currentStep + 1, answer: text }),
      }).catch(() => {});
    }

    // Crisis detection
    if (isCrisisText(text)) {
      const crisisTriage = buildCrisisTriage(newAnswers);
      const crisisMessage =
        "Thank you for telling me that. What you are feeling matters, and I want to make sure you get the right support right now. If you are in immediate danger, call 000 now. You can also call Lifeline on 13 11 14.";
      beginDetailsCollection(crisisMessage, crisisTriage, newAnswers);
      return;
    }

    // Ask AI for next question
    setLoading(true);
    const next = await fetchAINextQuestion(newAnswers, askedQuestions);

    if (next.shouldComplete || newAnswers.length >= MAX_CHECKIN_QUESTIONS) {
      const triageResult = await fetchAITriage(newAnswers, askedQuestions);
      setLoading(false);
      const closingMessage = buildRecommendationMessage(triageResult.classification);
      beginDetailsCollection(closingMessage, triageResult, newAnswers);
      return;
    }

    setLoading(false);
    setCurrentStep(newAnswers.length);
    setAskedQuestions((prev) => [...prev, next.question]);
    setTimeout(() => {
      addAssistantMessage(next.question);
    }, 300);
  };

  function beginDetailsCollection(message: string, triageResult: TriageResult, finalAnswers: CheckInAnswer[]) {
    setPendingTriage(triageResult);
    setPendingAnswers(finalAnswers);
    setTriage(triageResult);
    setPhase("details");
    setDetailStep(0);
    setContactInfo({});

    if (triageResult.crisis) {
      setShowCrisis(true);
    }

    const detailPrompt =
      "Before we finish, I can pass your details to support staff so they can follow up if needed. You can type 'skip' for any question. What name should we use?";

    setTimeout(() => {
      addAssistantMessage(`${message}\n\n${detailPrompt}`);
    }, 300);
  }

  function normalizeOptionalValue(value: string): string | undefined {
    const v = value.trim();
    if (!v) return undefined;
    if (["skip", "prefer not", "n/a", "na", "none"].includes(v.toLowerCase())) return undefined;
    return v;
  }

  function handleDetailSubmit(rawInput: string) {
    const text = rawInput.trim();
    if (!text) return;

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: "user",
      text,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");

    const normalized = normalizeOptionalValue(text);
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
      setContactInfo(nextInfo);
      if (!pendingTriage) return;
      finalizeWithTriage(
        "Thank you. I have saved your details and your support pathway now.",
        pendingTriage,
        pendingAnswers,
        nextInfo
      );
      return;
    }

    setContactInfo(nextInfo);
    setTimeout(() => {
      addAssistantMessage(nextPrompt);
    }, 300);
  }

  async function finalizeWithTriage(
    message: string,
    triageResult: TriageResult,
    finalAnswers: CheckInAnswer[],
    details?: { name?: string; phone?: string; address?: string }
  ) {
    setFinished(true);

    setTimeout(() => {
      addAssistantMessage(message);
    }, 300);

    // Persist completed session to backend
    if (sessionId) {
      try {
        await fetch(`${API_BASE_URL}/api/session/${sessionId}/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: details?.name,
            phone: details?.phone,
            address: details?.address,
            notes: triageResult.summary,
            resultType: classificationToResultType(triageResult.classification),
            flags: triageResult.flags,
          }),
        });
      } catch {}
    }
  }

  const progressPercent = Math.min(currentStep / MAX_CHECKIN_QUESTIONS, 1) * 100;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerRow}>
          {onBack ? (
            <TouchableOpacity onPress={onBack} style={styles.headerNavButton}>
              <Text style={styles.headerNavText}>← Back</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.headerNavPlaceholder} />
          )}
          <View style={styles.headerCenter}>
            <Text style={styles.headerLogo}>🌿 Hope Pathways</Text>
            <Text style={styles.headerSubtitle}>Support navigator</Text>
          </View>
          {onHome ? (
            <TouchableOpacity onPress={onHome} style={styles.headerNavButton}>
              <Text style={styles.headerNavText}>Home</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.headerNavPlaceholder} />
          )}
        </View>
      </View>

      {/* Progress dots */}
      <View style={styles.progressContainer}>
        <View style={styles.progressDots}>
          {Array.from({ length: MAX_CHECKIN_QUESTIONS }, (_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                i < currentStep && styles.dotDone,
                i === currentStep && styles.dotActive,
              ]}
            />
          ))}
        </View>
        <Text style={styles.progressText}>
          Step {Math.min(currentStep + 1, MAX_CHECKIN_QUESTIONS)} of {MAX_CHECKIN_QUESTIONS}
        </Text>
      </View>

      {/* Messages */}
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <ChatBubble message={item} />}
        contentContainerStyle={styles.messageList}
        onContentSizeChange={() =>
          flatListRef.current?.scrollToEnd({ animated: true })
        }
        ListFooterComponent={
          <>
            {loading && (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={COLORS.secondary} />
                <Text style={styles.loadingText}>Thinking…</Text>
              </View>
            )}
            {showCrisis && (
              <CrisisCard onContinue={() => setShowCrisis(false)} />
            )}
            {triage && !showCrisis && triage.classification !== "crisis" && finished && (
              <SupportCard classification={triage.classification} />
            )}
          </>
        }
      />

      {/* Text input */}
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder={finished ? "Check-in complete" : "Type your reply here..."}
          placeholderTextColor={COLORS.textSecondary}
          multiline
          editable={!loading && !finished}
          onSubmitEditing={() => handleSubmit(input)}
        />
        <TouchableOpacity
          style={[styles.sendButton, (loading || finished) && styles.sendButtonDisabled]}
          onPress={() => handleSubmit(input)}
          disabled={loading || finished}
        >
          <Text style={styles.sendText}>Send</Text>
        </TouchableOpacity>
      </View>

      {/* Restart */}
      <TouchableOpacity style={styles.restartButton} onPress={onRestart}>
        <Text style={styles.restartText}>↻ Restart demo</Text>
      </TouchableOpacity>
    </KeyboardAvoidingView>
  );
}

// --- API calls (matching frontend) ---

interface NextQuestionPayload {
  question: string;
  shouldComplete: boolean;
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

    const res = await fetch(`${API_BASE_URL}/api/triage/next-question`, {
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
    return { question: data.question, shouldComplete: !!data.shouldComplete };
  } catch {
    const lastAnswer = answers.length > 0 ? answers[answers.length - 1].answer : "";
    return {
      question: buildFallbackPrompt(lastAnswer),
      shouldComplete: answers.length >= 4,
    };
  }
}

async function fetchAITriage(answers: CheckInAnswer[], askedQuestions: string[]): Promise<TriageResult> {
  try {
    const entries = answers.map((a, idx) => ({
      question: askedQuestions[idx] ?? `Check-in question ${a.step}`,
      answer: a.answer,
    }));

    const res = await fetch(`${API_BASE_URL}/api/triage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entries }),
    });

    if (!res.ok) throw new Error(`API returned ${res.status}`);
    return (await res.json()) as TriageResult;
  } catch {
    return buildTriage(answers);
  }
}

// --- Helper functions (matching frontend logic) ---

function stripTriageBlock(text: string): string {
  return text.replace(/<TRIAGE>[\s\S]*?<\/TRIAGE>/g, "").trim();
}

function buildFallbackPrompt(lastUserText: string): string {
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
  if (text.length < 12) return "Thanks for sharing that with me.";
  return "Thank you for sharing that, it sounds like this has been really hard.";
}

function isCrisisText(text: string): boolean {
  const lower = text.toLowerCase();
  const signals = [
    "suicide", "kill myself", "end it", "end my life", "self harm", "self-harm",
    "harm myself", "harm others", "immediate danger", "i can't go on", "i cant go on",
    "i want to end it", "i don't want to be here", "i dont want to be here",
  ];
  return signals.some((signal) => lower.includes(signal));
}

function buildTriage(answers: CheckInAnswer[]): TriageResult {
  const transcript = answers.map((a) => a.answer).join(" ").toLowerCase();
  let classification: Classification = "hub_referral";

  if (isCrisisText(transcript)) {
    classification = "crisis";
  } else if (includesAny(transcript, ["community", "peer", "group", "connection", "not ready for clinic"])) {
    classification = "peer_support";
  } else if (
    includesAny(transcript, ["information", "tips", "coping", "resources", "just want info", "self help"]) &&
    !includesAny(transcript, ["struggling", "not coping", "hard", "overwhelmed"])
  ) {
    classification = "self_guided";
  }

  const flags = deriveFlags(transcript);
  const language = detectLanguage(answers.map((a) => a.answer).join(" "));

  return {
    classification,
    crisis: classification === "crisis",
    summary: buildSummary(answers, classification),
    recommended_resource: recommendedResource(classification),
    language_detected: language,
    flags,
  };
}

function buildCrisisTriage(answers: CheckInAnswer[]): TriageResult {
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
  if (includesAny(transcript, ["first time", "never spoken", "not before", "new to this"])) flags.push("first_time_seeker");
  if (includesAny(transcript, ["alone", "no one", "isolated", "by myself"])) flags.push("social_isolation");
  if (includesAny(transcript, ["emergency", "ed", "hospital", "psych ward", "presented"])) flags.push("previous_ed_presentation");
  if (includesAny(transcript, ["interpreter", "migrant", "refugee", "english is not my first language"])) flags.push("cald_background");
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
  if (classification === "crisis") {
    return "Thank you for telling me that. What you are feeling matters. If you are in immediate danger, call 000 now. You can also call Lifeline on 13 11 14.";
  }
  return "Thank you for sharing so honestly. The Hope Pathways Health and Wellbeing Hub sounds like a strong next step, and it is free walk-in support in Newcastle CBD (Mon-Fri 9am-8pm, Sat 10am-4pm). If your safety changes at any point, call Lifeline on 13 11 14.";
}

function classificationToResultType(classification: Classification): string {
  if (classification === "crisis") return "crisis";
  if (classification === "peer_support") return "peer";
  if (classification === "self_guided") return "info";
  return "hub";
}

// --- Styles matching frontend CSS ---

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.cardBackground,
  },
  header: {
    backgroundColor: COLORS.primary,
    paddingTop: Platform.OS === "web" ? 20 : 48,
    paddingBottom: 16,
    paddingHorizontal: 16,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerCenter: {
    alignItems: "center",
    flex: 1,
  },
  headerNavButton: {
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  headerNavText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  headerNavPlaceholder: {
    width: 50,
  },
  headerLogo: {
    fontSize: 18,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 13,
    color: "rgba(255,255,255,0.85)",
    marginTop: 2,
  },
  progressContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 20,
    backgroundColor: COLORS.surface,
  },
  progressDots: {
    flexDirection: "row",
    gap: 6,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#CDD5DB",
  },
  dotActive: {
    backgroundColor: COLORS.secondary,
  },
  dotDone: {
    backgroundColor: COLORS.accent,
  },
  progressText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontWeight: "600",
    marginLeft: 8,
  },
  messageList: {
    paddingVertical: 20,
    paddingHorizontal: 20,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  loadingText: {
    marginLeft: 8,
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.surface,
    gap: 10,
  },
  input: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 2,
    borderColor: COLORS.surface,
    borderRadius: 12,
    fontSize: 15,
    backgroundColor: COLORS.background,
    color: COLORS.textSecondary,
  },
  sendButton: {
    backgroundColor: COLORS.secondary,
    borderRadius: 50,
    paddingHorizontal: 22,
    paddingVertical: 10,
    justifyContent: "center",
  },
  sendButtonDisabled: {
    opacity: 0.5,
  },
  sendText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 15,
  },
  restartButton: {
    alignItems: "center",
    paddingVertical: 12,
  },
  restartText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
});
