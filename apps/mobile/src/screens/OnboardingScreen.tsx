import React, { useState } from "react";
import { Switch, Text, View } from "react-native";
import { APP_NAME } from "@payana/core";
import { Screen, Heading, Subtext, Button, colors } from "../components/ui.js";
import { useSettingsStore } from "../state/settingsStore.js";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";

type Props = NativeStackScreenProps<RootStackParamList, "Onboarding">;

export function OnboardingScreen({ navigation }: Props) {
  const [confirmed, setConfirmed] = useState(false);
  const update = useSettingsStore((s) => s.update);

  return (
    <Screen>
      <Heading>{APP_NAME}</Heading>
      <Subtext>
        A consent-based way to share a trip with people you trust — a cab, auto, shared auto or bus ride. You stay
        in control of every share; it always expires, and you can stop it instantly.
      </Subtext>

      <View style={{ backgroundColor: colors.surface, borderRadius: 14, padding: 16, marginBottom: 20 }}>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>Before you start</Text>
        <Text style={{ color: colors.textMuted, marginBottom: 10, lineHeight: 20 }}>
          • This app is for adults (18+) only.{"\n"}
          • In an emergency, always call 112 first — this app supplements emergency services, it never replaces
          them.{"\n"}
          • There is no hidden mode: sharing always shows a visible, persistent indicator. If you're being watched
          and need a quiet way to signal for help, use Silent SOS instead of trying to hide the app.{"\n"}
          • Nothing you share is used for ads, analytics or sold to anyone — see Settings → Privacy.
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Switch value={confirmed} onValueChange={setConfirmed} />
          <Text style={{ color: colors.text, flex: 1 }}>I confirm I am 18 or older and I understand the above.</Text>
        </View>
      </View>

      <Button
        label="Continue"
        disabled={!confirmed}
        onPress={async () => {
          await update({ ageConfirmed: true });
          navigation.replace("Home");
        }}
      />
    </Screen>
  );
}
