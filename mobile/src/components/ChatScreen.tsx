import React, { useRef } from "react";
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
import { ChatMessage, TriageResult } from "../types";
import { COLORS, API_BASE_URL, DEMO_SESSION_ID } from "../constants";
import { parseTriageFromReply } from "../utils/triageParser";
import { detectLocalCrisis } from "../utils/crisisDetection";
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
}

function getMockReply(userMessage: string): string {
  const lower = userMessage.toLowerCase();

  if (detectLocalCrisis(userMessage)) {
    return (
      "Thank you for telling me. What you're feeling matters, and it's important to get support right now. " +
      "You can call Lifeline on 13 11 14, or call 000 if you are in immediate danger.\n\n" +
      '<TRIAGE>{"classification":"crisis","crisis":true,"summary":"User expressed crisis-level distress.","recommended_resource":"Lifeline 13 11 14 or call 000","language_detected":"en","flags":["crisis_detected"]}</TRIAGE>'
    );
  }

  if (
    lower.includes("stressed") ||
    lower.includes("anxious") ||
    lower.includes("worried") ||
    lower.includes("overwhelmed")
  ) {
    return "I'm sorry you're feeling this way. It makes sense that this has been hard. Can I ask how long you've been feeling like this?";
  }

  if (
    lower.includes("weeks") ||
    lower.includes("months") ||
    lower.includes("long time") ||
    lower.includes("a while")
  ) {
    return (
      "Thank you for sharing that. It sounds like you may benefit from talking to someone in person. " +
      "Hope Pathways can connect you with walk-in support.\n\n" +
      '<TRIAGE>{"classification":"hub_referral","crisis":false,"summary":"User has been experiencing ongoing distress and may benefit from in-person support.","recommended_resource":"Evolve Mental Health & Wellbeing Hub","language_detected":"en","flags":["first_time_seeker"]}</TRIAGE>'
    );
  }

  if (
    lower.includes("okay") ||
    lower.includes("fine") ||
    lower.includes("not great") ||
    lower.includes("bit down")
  ) {
    return "Thanks for sharing. It's completely okay to feel that way. Would you like to tell me a bit more about what's been on your mind?";
  }

  if (
    lower.includes("information") ||
    lower.includes("resources") ||
    lower.includes("learn") ||
    lower.includes("tips")
  ) {
    return (
      "That's a great step. There are some helpful self-guided resources I can share with you.\n\n" +
      '<TRIAGE>{"classification":"self_guided","crisis":false,"summary":"User is looking for information and self-guided resources.","recommended_resource":"Beyond Blue, SANE Forums","language_detected":"en","flags":["first_time_seeker","information_seeking"]}</TRIAGE>'
    );
  }

  return "Thank you for sharing that with me. It takes courage to talk about how you're feeling. Can you tell me a bit more about what's been going on?";
}

export default function ChatScreen({
  messages,
  setMessages,
  triage,
  setTriage,
  loading,
  setLoading,
}: ChatScreenProps) {
  const [input, setInput] = React.useState("");
  const flatListRef = useRef<FlatList>(null);
  const [showCrisis, setShowCrisis] = React.useState(false);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: "user",
      text,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    // Local crisis detection
    if (detectLocalCrisis(text)) {
      setShowCrisis(true);
    }

    let replyText: string;

    try {
      const res = await fetch(`${API_BASE_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: DEMO_SESSION_ID,
          message: text,
          channel: "mobile",
        }),
      });

      if (!res.ok) throw new Error("Backend error");
      const data = await res.json();
      replyText = data.reply;
    } catch {
      replyText = getMockReply(text);
    }

    const { cleanReply, triage: parsedTriage } =
      parseTriageFromReply(replyText);

    if (parsedTriage) {
      setTriage(parsedTriage);
      if (parsedTriage.crisis) {
        setShowCrisis(true);
      }
    }

    const assistantMsg: ChatMessage = {
      id: (Date.now() + 1).toString(),
      sender: "assistant",
      text: cleanReply,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, assistantMsg]);
    setLoading(false);
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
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
            {triage &&
              !showCrisis &&
              triage.classification !== "crisis" && (
                <SupportCard classification={triage.classification} />
              )}
          </>
        }
      />

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="Type a message…"
          placeholderTextColor={COLORS.mutedText}
          multiline
          editable={!loading}
        />
        <TouchableOpacity
          style={[styles.sendButton, loading && styles.sendButtonDisabled]}
          onPress={sendMessage}
          disabled={loading}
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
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
