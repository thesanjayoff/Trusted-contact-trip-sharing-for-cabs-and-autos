import React from "react";
import { Linking, Text } from "react-native";
import { OFFICIAL_EMERGENCY_NUMBER } from "@payana/core";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";
import { Screen, Heading, Subtext, Card, Button, colors } from "../components/ui.js";
import { useT } from "../i18n/useT.js";

type Props = NativeStackScreenProps<RootStackParamList, "Help">;

export function HelpScreen({}: Props) {
  const t = useT();

  return (
    <Screen>
      <Heading>Help & safety</Heading>

      <Card style={{ borderColor: colors.danger }}>
        <Text style={{ color: colors.danger, fontWeight: "800", fontSize: 16, marginBottom: 8 }}>
          In an emergency, call {OFFICIAL_EMERGENCY_NUMBER} first
        </Text>
        <Subtext>This app supplements emergency services. It never replaces them, and never dials for you unless you turned that on in Settings.</Subtext>
        <Button label={`Call ${OFFICIAL_EMERGENCY_NUMBER}`} variant="danger" onPress={() => Linking.openURL(`tel:${OFFICIAL_EMERGENCY_NUMBER}`)} />
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>{t("sos.title")}</Text>
        <Text style={{ color: colors.textMuted, marginBottom: 8 }}>{t("sos.body")}</Text>
        <Text style={{ color: colors.textMuted }}>{t("sos.learnPhoneSos")}</Text>
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>No hidden mode</Text>
        <Text style={{ color: colors.textMuted }}>
          Sharing always shows a visible notification on this phone. There's no way to hide it, and no duress mode
          that fakes "stopped" — if you're being watched and need to signal for help quietly, use Silent SOS from the
          active trip screen instead.
        </Text>
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>For your contacts</Text>
        <Text style={{ color: colors.textMuted }}>
          A contact opens your share link in their browser — no account, no app install. They can see your live
          location, status and vehicle while the share is active, acknowledge an alert, or leave the share at any
          time. The link stops working the moment you end the trip or it expires.
        </Text>
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>If you lose data connection</Text>
        <Text style={{ color: colors.textMuted }}>{t("offline.noConnection")}</Text>
      </Card>
    </Screen>
  );
}
