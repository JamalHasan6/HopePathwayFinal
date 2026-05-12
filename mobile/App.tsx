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
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5FAF7",
  },
});