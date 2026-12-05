import React, { useEffect, useState } from "react";
import { Alert, Linking, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";
import { Screen, Heading, Subtext, Card, Button, colors } from "../components/ui.js";
import { useT } from "../i18n/useT.js";
import { listTrips, deleteEverything } from "../storage/appStorage.js";
import { tripRuntime } from "../runtime/tripRuntime.js";
import type { StoredTrip } from "../types.js";

type Props = NativeStackScreenProps<RootStackParamList, "SafetyCheck">;

export function SafetyCheckScreen({ navigation }: Props) {
  const t = useT();
  const [trips, setTrips] = useState<StoredTrip[]>([]);

  useEffect(() => {
    void listTrips().then(setTrips);
  }, []);

  const activeTrips = trips.filter((s) =>
    ["active", "awaiting_are_you_ok", "alert_contacts_notified", "check_in_overdue"].includes(s.trip.status)
  );

  return (
    <Screen>
      <Heading>{t("safetyCheck.title")}</Heading>
      <Subtext>{t("safetyCheck.intro")}</Subtext>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>{t("safetyCheck.activeSharesHeading")}</Text>
        {activeTrips.length === 0 && <Text style={{ color: colors.textMuted }}>{t("safetyCheck.noActiveShares")}</Text>}
        {activeTrips.map((s) => (
          <View key={s.trip.id} style={{ paddingVertical: 6 }}>
            <Text style={{ color: colors.text }}>
              {t("safetyCheck.tripSummary", {
                destination: s.trip.destinationLabel,
                count: s.recipients.length,
                status: s.trip.status,
              })}
            </Text>
          </View>
        ))}
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>{t("safetyCheck.locationAppsHeading")}</Text>
        <Text style={{ color: colors.textMuted, marginBottom: 10 }}>{t("safetyCheck.osExplainer")}</Text>
        <Button label={t("safetyCheck.openLocationSettings")} variant="secondary" onPress={() => Linking.openSettings()} />
      </Card>

      <Subtext>{t("safetyCheck.guidance")}</Subtext>

      <Button
        label={t("safetyCheck.deleteEverything")}
        variant="danger"
        onPress={() =>
          Alert.alert(t("safetyCheck.deleteConfirmTitle"), t("safetyCheck.deleteConfirmBody"), [
            { text: t("common.cancel"), style: "cancel" },
            {
              text: t("safetyCheck.deleteEverything"),
              style: "destructive",
              onPress: async () => {
                await tripRuntime.stopSharingWithEveryone().catch(() => {});
                await deleteEverything();
                navigation.replace("Home");
              },
            },
          ])
        }
      />
    </Screen>
  );
}
