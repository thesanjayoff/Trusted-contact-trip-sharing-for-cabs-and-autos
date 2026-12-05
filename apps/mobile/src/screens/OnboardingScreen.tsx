import React, { useState } from "react";
import { Switch, Text, View } from "react-native";
import { APP_NAME } from "@payana/core";
import { Screen, Heading, Subtext, Button, colors } from "../components/ui.js";
import { useSettingsStore } from "../state/settingsStore.js";
import { useT } from "../i18n/useT.js";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";

type Props = NativeStackScreenProps<RootStackParamList, "Onboarding">;

export function OnboardingScreen({ navigation }: Props) {
  const [confirmed, setConfirmed] = useState(false);
  const update = useSettingsStore((s) => s.update);
  const t = useT();

  return (
    <Screen>
      <Heading>{APP_NAME}</Heading>
      <Subtext>{t("onboarding.intro")}</Subtext>

      <View style={{ backgroundColor: colors.surface, borderRadius: 14, padding: 16, marginBottom: 20 }}>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>
          {t("onboarding.beforeStartHeading")}
        </Text>
        <Text style={{ color: colors.textMuted, marginBottom: 10, lineHeight: 20 }}>{t("onboarding.bullets")}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Switch value={confirmed} onValueChange={setConfirmed} />
          <Text style={{ color: colors.text, flex: 1 }}>{t("onboarding.ageCheckboxLabel")}</Text>
        </View>
      </View>

      <Button
        label={t("onboarding.continue")}
        disabled={!confirmed}
        onPress={async () => {
          await update({ ageConfirmed: true });
          navigation.replace("Home");
        }}
      />
    </Screen>
  );
}
