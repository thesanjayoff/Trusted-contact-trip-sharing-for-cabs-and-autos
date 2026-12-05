import React, { useEffect } from "react";
import { Pressable, Switch, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";
import { Screen, Heading, Card, colors } from "../components/ui.js";
import { useSettingsStore } from "../state/settingsStore.js";
import { useT } from "../i18n/useT.js";

type Props = NativeStackScreenProps<RootStackParamList, "Settings">;

export function SettingsScreen({}: Props) {
  const { settings, loaded, load, update } = useSettingsStore();
  const t = useT();

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  return (
    <Screen>
      <Heading>{t("settings.title")}</Heading>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 10 }}>{t("settings.language")}</Text>
        <View style={{ flexDirection: "row", gap: 10 }}>
          {(["en", "ta"] as const).map((locale) => (
            <Pressable
              key={locale}
              onPress={() => update({ locale })}
              style={{
                paddingVertical: 8,
                paddingHorizontal: 16,
                borderRadius: 999,
                backgroundColor: settings.locale === locale ? colors.accent : colors.surfaceAlt,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Text style={{ color: settings.locale === locale ? "#04121f" : colors.textMuted, fontWeight: "700" }}>
                {locale === "en" ? "English" : "தமிழ்"}
              </Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <Card>
        <Row label={t("settings.batterySaver")} value={settings.batterySaver} onChange={(v) => update({ batterySaver: v })} />
        <Row
          label={t("settings.autoDial")}
          value={settings.autoDialEmergencyEnabled}
          onChange={(v) => update({ autoDialEmergencyEnabled: v })}
        />
        <Row label={t("settings.appLock")} value={settings.appLockEnabled} onChange={(v) => update({ appLockEnabled: v })} />
        <Row
          label={t("settings.voicePrompts")}
          value={settings.voicePromptsEnabled}
          onChange={(v) => update({ voicePromptsEnabled: v })}
        />
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>{t("settings.privacyHeading")}</Text>
        <Text style={{ color: colors.textMuted, lineHeight: 20 }}>{t("privacy.notice")}</Text>
      </Card>
    </Screen>
  );
}

function Row({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 8 }}>
      <Text style={{ color: colors.text, flex: 1 }}>{label}</Text>
      <Switch value={value} onValueChange={onChange} />
    </View>
  );
}
