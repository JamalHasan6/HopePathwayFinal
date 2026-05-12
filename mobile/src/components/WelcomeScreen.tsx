import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { COLORS } from "../constants";

interface WelcomeScreenProps {
  onStart: () => void;
}

export default function WelcomeScreen({ onStart }: WelcomeScreenProps) {
  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.emoji}>🌿</Text>
        <Text style={styles.title}>Hope Pathways</Text>
        <Text style={styles.subtitle}>Mental Health Navigation Platform</Text>
        <Text style={styles.description}>
          A safe place to start a conversation.
        </Text>
        <TouchableOpacity style={styles.button} onPress={onStart}>
          <Text style={styles.buttonText}>Start Chat</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.footer}>
        Hope Pathways is not an emergency service. If you are in immediate
        danger, call 000.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: "center",
    alignItems: "center",
    padding: 32,
  },
  content: {
    alignItems: "center",
  },
  emoji: {
    fontSize: 64,
    marginBottom: 16,
  },
  title: {
    fontSize: 32,
    fontWeight: "700",
    color: COLORS.darkTeal,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: COLORS.primaryGreen,
    fontWeight: "600",
    marginBottom: 24,
  },
  description: {
    fontSize: 18,
    color: COLORS.mutedText,
    textAlign: "center",
    marginBottom: 40,
    lineHeight: 26,
  },
  button: {
    backgroundColor: COLORS.primaryGreen,
    paddingHorizontal: 48,
    paddingVertical: 16,
    borderRadius: 12,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "600",
  },
  footer: {
    position: "absolute",
    bottom: 40,
    fontSize: 12,
    color: COLORS.mutedText,
    textAlign: "center",
    paddingHorizontal: 24,
    lineHeight: 18,
  },
});
