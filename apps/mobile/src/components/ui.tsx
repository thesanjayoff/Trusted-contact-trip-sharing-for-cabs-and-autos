import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export const colors = {
  bg: "#0f172a",
  surface: "#1e293b",
  surfaceAlt: "#273449",
  border: "#334155",
  text: "#e2e8f0",
  textMuted: "#94a3b8",
  accent: "#38bdf8",
  danger: "#f87171",
  warning: "#fbbf24",
  success: "#4ade80",
};

export function Screen({ children, scroll = true }: { children: React.ReactNode; scroll?: boolean }) {
  const Inner = scroll ? ScrollView : View;
  return (
    <SafeAreaView style={styles.safe}>
      <Inner contentContainerStyle={scroll ? styles.scrollContent : styles.content} style={!scroll ? styles.content : undefined}>
        {children}
      </Inner>
    </SafeAreaView>
  );
}

export function Heading({ children }: { children: React.ReactNode }) {
  return <Text style={styles.heading}>{children}</Text>;
}

export function Subtext({ children }: { children: React.ReactNode }) {
  return <Text style={styles.subtext}>{children}</Text>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.button,
        variant === "secondary" && styles.buttonSecondary,
        variant === "danger" && styles.buttonDanger,
        variant === "ghost" && styles.buttonGhost,
        disabled && styles.buttonDisabled,
      ]}
    >
      <Text style={[styles.buttonText, variant === "ghost" && styles.buttonTextGhost]}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ text, tone = "default" }: { text: string; tone?: "default" | "warning" | "danger" | "success" }) {
  return (
    <View
      style={[
        styles.badge,
        tone === "warning" && { backgroundColor: colors.warning },
        tone === "danger" && { backgroundColor: colors.danger },
        tone === "success" && { backgroundColor: colors.success },
      ]}
    >
      <Text style={styles.badgeText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { flex: 1, padding: 20 },
  scrollContent: { padding: 20, paddingBottom: 48 },
  heading: { color: colors.text, fontSize: 24, fontWeight: "700", marginBottom: 8 },
  subtext: { color: colors.textMuted, fontSize: 14, marginBottom: 16, lineHeight: 20 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  button: {
    backgroundColor: colors.accent,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginBottom: 10,
  },
  buttonSecondary: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border },
  buttonDanger: { backgroundColor: colors.danger },
  buttonGhost: { backgroundColor: "transparent" },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: "#04121f", fontWeight: "700", fontSize: 15 },
  buttonTextGhost: { color: colors.accent },
  badge: {
    alignSelf: "flex-start",
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 8,
  },
  badgeText: { color: colors.text, fontSize: 12, fontWeight: "600" },
});
