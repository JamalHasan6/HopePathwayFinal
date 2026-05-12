import React, { useState } from "react";
import { View, Platform, StyleSheet, useWindowDimensions } from "react-native";
import { ChatMessage, TriageResult } from "./src/types";
import WelcomeScreen from "./src/components/WelcomeScreen";
import ChatScreen from "./src/components/ChatScreen";

export default function App() {
  const [started, setStarted] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [triage, setTriage] = useState<TriageResult | null>(null);
  const [loading, setLoading] = useState(false);
  const { height } = useWindowDimensions();

  const handleRestart = () => {
    setStarted(false);
    setMessages([]);
    setTriage(null);
    setLoading(false);
  };

  if (!started) {
    return (
      <View style={[styles.container, { minHeight: height }]}>
        <WelcomeScreen onStart={() => setStarted(true)} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { minHeight: height }]}>
      <ChatScreen
        messages={messages}
        setMessages={setMessages}
        triage={triage}
        setTriage={setTriage}
        loading={loading}
        setLoading={setLoading}
        onRestart={handleRestart}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    maxWidth: 480,
    ...(Platform.OS === "web"
      ? { marginLeft: "auto" as any, marginRight: "auto" as any, shadowColor: "#253240", shadowOpacity: 0.08, shadowRadius: 40, shadowOffset: { width: 0, height: 16 } }
      : {}),
  },
});