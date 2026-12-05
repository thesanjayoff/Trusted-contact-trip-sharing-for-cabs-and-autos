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
      <Heading>{t("help.title")}</Heading>

      <Card style={{ borderColor: colors.danger }}>
        <Text style={{ color: colors.danger, fontWeight: "800", fontSize: 16, marginBottom: 8 }}>
          {t("help.emergencyTitle", { number: OFFICIAL_EMERGENCY_NUMBER })}
        </Text>
        <Subtext>{t("help.emergencyBody")}</Subtext>
        <Button label={t("common.call112")} variant="danger" onPress={() => Linking.openURL(`tel:${OFFICIAL_EMERGENCY_NUMBER}`)} />
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>{t("sos.title")}</Text>
        <Text style={{ color: colors.textMuted, marginBottom: 8 }}>{t("sos.body")}</Text>
        <Text style={{ color: colors.textMuted }}>{t("sos.learnPhoneSos")}</Text>
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>{t("help.noHiddenHeading")}</Text>
        <Text style={{ color: colors.textMuted }}>{t("help.noHiddenBody")}</Text>
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>{t("help.forContactsHeading")}</Text>
        <Text style={{ color: colors.textMuted }}>{t("help.forContactsBody")}</Text>
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>{t("help.offlineHeading")}</Text>
        <Text style={{ color: colors.textMuted }}>{t("offline.noConnection")}</Text>
      </Card>
    </Screen>
  );
}
