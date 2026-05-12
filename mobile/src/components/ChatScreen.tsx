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
  ScrollView,
} from "react-native";
import { ChatMessage, TriageResult, CheckInAnswer, Classification } from "../types";
import { COLORS, API_BASE_URL, INITIAL_MESSAGE } from "../constants";
import ChatBubble from "./ChatBubble";
import SupportCard from "./SupportCard";
import CrisisCard from "./CrisisCard";

type QuestionId = "opening" | "hardest" | "support" | "previous_support";

const QUESTION_FLOW: QuestionId[] = ["opening", "hardest", "support", "previous_support"];

const QUESTION_LABELS: Record<QuestionId, string> = {
  opening: "How have you been feeling today, or what brought you here?",
  hardest: "How long has this been feeling this heavy, and what has been the hardest part lately?",
  support: "Do you have anyone around you right now who feels safe to lean on?",
  previous_support: "Have you used any mental health support before, and what was that like for you?",
};

const QUICK_REPLIES: Record<QuestionId, string[]> = {
  opening: ["I feel overwhelmed", "I am not coping well", "I need support", "I want information"],
  hardest: ["A few days", "A few weeks", "A few months", "I am not sure"],
  support: ["Yes, someone is with me", "I have one person", "Not really", "I am alone"],
  previous_support: ["First time", "GP or counsellor before", "Emergency before", "Peer support before"],
};

interface ChatScreenProps {
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  triage: TriageResult | null;
  setTriage: React.Dispatch<React.SetStateAction<TriageResult | null>>;
  loading: boolean;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
}

export default function ChatScreen({
  messages,
  setMessages,
  triage,
  setTriage,
  loading,
  setLoading,
}: ChatScreenProps) {
  const [input, setInput] = useState("");
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState<CheckInAnswer[]>([]);
  const [finished, setFinished] = useState(false);
  const [showCrisis, setShowCrisis] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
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
        {
          id: "1",
          sender: "assistant",
          text: INITIAL_MESSAGE,
          timestamp: Date.now(),
        },
      ]);
    }
  }, []);

  const addAssistantMessage = (text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: (Date.now() + Math.random()).toString(),
        sender: "assistant",
        text,
        timestamp: Date.now(),
      },
    ]);
  };

  const handleSubmit = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || loading || finished) return;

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
      setTriage(crisisTriage);
      setShowCrisis(true);
      setFinished(true);
      setTimeout(() => {
        addAssistantMessage(
          "Thank you for telling me that. What you are feeling matters, and I want to make sure you get the right support right now. If you are in immediate danger, call 000 now. You can also call Lifeline on 13 11 14."
        );
      }, 400);
      completeSession(newAnswers, crisisTriage);
      return;
    }

    const nextStep = currentStep + 1;

    // Check if distressed and should skip support question
    const userSeemsDistressed = currentStep <= 1 && isDistressedText(text);
    const shouldSkipSupport = userSeemsDistressed && nextStep === 2;
    const effectiveNextStep = shouldSkipSupport ? 3 : nextStep;

    if (effectiveNextStep < QUESTION_FLOW.length) {
      setCurrentStep(effectiveNextStep);
      setTimeout(() => {
        const reflection = buildReflection(text);
        const nextQuestion = QUESTION_LABELS[QUESTION_FLOW[effectiveNextStep]];
        addAssistantMessage(`${reflection} ${nextQuestion}`);
      }, 400);
      return;
    }

    // All questions answered — get triage
    setLoading(true);
    const triageResult = await fetchAITriage(newAnswers);
    setTriage(triageResult);
    setFinished(true);
    setLoading(false);

    if (triageResult.crisis) {
      setShowCrisis(true);
    }

    setTimeout(() => {
      addAssistantMessage(buildRecommendationMessage(triageResult.classification));
    }, 400);

    completeSession(newAnswers, triageResult);
  };

  const completeSession = async (finalAnswers: CheckInAnswer[], triageResult: TriageResult) => {
    if (!sessionId) return;
    try {
      await fetch(`${API_BASE_URL}/api/session/${sessionId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notes: triageResult.summary,
          resultType: classificationToResultType(triageResult.classification),
          flags: triageResult.flags,
        }),
      });
    } catch {}
  };

  const currentQuestionId = QUESTION_FLOW[currentStep];
  const quickReplies = !finished && !loading ? QUICK_REPLIES[currentQuestionId] : [];

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      {/* Progress bar */}
      <View style={styles.progressContainer}>
        <View style={styles.progressBar}>
          <View
            style={[
              styles.progressFill,
              { width: `${(Math.min(currentStep, QUESTION_FLOW.length - 1) / (QUESTION_FLOW.length - 1)) * 100}%` },
            ]}
          />
        </View>
        <Text style={styles.progressText}>
          Step {Math.min(currentStep + 1, QUESTION_FLOW.length)} of {QUESTION_FLOW.length}
        </Text>
      </View>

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
                <ActivityIndicator size="small" color={COLORS.primaryGreen} />
                <Text style={styles.loadingText}>Thinking…</Text>
              </View>
            )}
            {showCrisis && (
              <CrisisCard onContinue={() => setShowCrisis(false)} />
            )}
            {triage && !showCrisis && triage.classification !== "crisis" && (
              <SupportCard classification={triage.classification} />
            )}
          </>
        }
      />

      {/* Quick reply options */}
      {quickReplies.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.optionsRow}
        >
          {quickReplies.map((option) => (
            <TouchableOpacity
              key={option}
              style={styles.optionButton}
              onPress={() => handleSubmit(option)}
            >
              <Text style={styles.optionText}>{option}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {/* Text input */}
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder={finished ? "Check-in complete" : "Type your reply here…"}
          placeholderTextColor={COLORS.mutedText}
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

      <Text style={styles.footer}>
        Hope Pathways is not an emergency service. If you are in immediate
        danger, call 000.
      </Text>
    </KeyboardAvoidingView>
  );
}

// --- Helper functions (same logic as frontend) ---

async function fetchAITriage(answers: CheckInAnswer[]): Promise<TriageResult> {
  try {
    const entries = answers.map((a) => ({
      question: QUESTION_LABELS[QUESTION_FLOW[a.step - 1]] ?? `Question ${a.step}`,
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

function isDistressedText(text: string): boolean {
  const lower = text.toLowerCase();
  const signals = ["overwhelmed", "not coping", "panic", "hopeless", "breaking down", "exhausted"];
  return signals.some((signal) => lower.includes(signal));
}

function buildTriage(answers: CheckInAnswer[]): TriageResult {
  const transcript = answers.map((a) => a.answer).join(" ").toLowerCase();
  let classification: Classification = "hub_referral";

  if (isCrisisText(transcript)) {
    classification = "crisis";
  } else if (includesAny(transcript, ["community", "peer", "group", "connection"])) {
    classification = "peer_support";
  } else if (
    includesAny(transcript, ["information", "tips", "coping", "resources", "self help"]) &&
    !includesAny(transcript, ["struggling", "not coping", "hard", "overwhelmed"])
  ) {
    classification = "self_guided";
  }

  const flags = deriveFlags(transcript);
  return {
    classification,
    crisis: classification === "crisis",
    summary: buildSummary(answers, classification),
    recommended_resource: recommendedResource(classification),
    language_detected: "en",
    flags,
  };
}

function buildCrisisTriage(answers: CheckInAnswer[]): TriageResult {
  return {
    classification: "crisis",
    crisis: true,
    summary: "The person shared language indicating immediate safety risk.",
    recommended_resource: "Lifeline 13 11 14 / Emergency 000",
    language_detected: "en",
    flags: deriveFlags(answers.map((a) => a.answer).join(" ")),
  };
}

function buildSummary(answers: CheckInAnswer[], classification: Classification): string {
  const keyPoints = answers.slice(0, 3).map((a) => a.answer).join(" | ");
  if (classification === "self_guided") {
    return `Person reports mild to moderate stress and is primarily seeking practical information. Main themes: ${keyPoints}.`;
  }
  if (classification === "peer_support") {
    return `Person is experiencing distress and appears to value connection-based support. Main themes: ${keyPoints}.`;
  }
  if (classification === "crisis") {
    return "Person disclosed high-risk language suggestive of immediate safety concerns.";
  }
  return `Person appears to be struggling and would likely benefit from in-person support. Main themes: ${keyPoints}.`;
}

function deriveFlags(transcript: string): string[] {
  const flags: string[] = [];
  if (includesAny(transcript, ["first time", "never spoken", "not before"])) flags.push("first_time_seeker");
  if (includesAny(transcript, ["alone", "no one", "isolated"])) flags.push("social_isolation");
  if (includesAny(transcript, ["emergency", "hospital", "psych ward"])) flags.push("previous_ed_presentation");
  return flags;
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  progressContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: COLORS.cardBackground,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },
  progressBar: {
    height: 6,
    backgroundColor: "#E5E7EB",
    borderRadius: 3,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: COLORS.primaryGreen,
    borderRadius: 3,
  },
  progressText: {
    fontSize: 12,
    color: COLORS.mutedText,
    marginTop: 4,
    textAlign: "center",
  },
  messageList: {
    paddingTop: 12,
    paddingBottom: 8,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  loadingText: {
    marginLeft: 8,
    color: COLORS.mutedText,
    fontSize: 14,
  },
  optionsRow: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  optionButton: {
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderColor: COLORS.primaryGreen,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginRight: 8,
  },
  optionText: {
    color: COLORS.primaryGreen,
    fontSize: 14,
    fontWeight: "600",
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: "#E5E7EB",
    backgroundColor: COLORS.cardBackground,
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 16,
    maxHeight: 100,
    color: COLORS.text,
  },
  sendButton: {
    backgroundColor: COLORS.primaryGreen,
    borderRadius: 20,
    paddingHorizontal: 20,
    paddingVertical: 10,
    marginLeft: 8,
    justifyContent: "center",
  },
  sendButtonDisabled: {
    opacity: 0.5,
  },
  sendText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 16,
  },
  footer: {
    fontSize: 11,
    color: COLORS.mutedText,
    textAlign: "center",
    paddingVertical: 6,
    paddingHorizontal: 16,
    backgroundColor: COLORS.cardBackground,
  },
});
