import React, { useEffect } from "react";
import { Text, View } from "react-native";
import { APP_NAME } from "@payana/core";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";
import { Screen, Heading, Subtext, Card, Button, Badge, colors } from "../components/ui.js";
import { useTripRuntime } from "../state/useTripRuntime.js";
import { useContactsStore } from "../state/contactsStore.js";
import { useT } from "../i18n/useT.js";
import { TRIP_STATUS_KEY } from "../i18n/statusLabels.js";

type Props = NativeStackScreenProps<RootStackParamList, "Home">;

export function HomeScreen({ navigation }: Props) {
  const { trip } = useTripRuntime();
  const { contacts, load, loaded } = useContactsStore();
  const t = useT();

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const hasActiveTrip = trip && !["ended_by_traveller", "expired"].includes(trip.status);

  return (
    <Screen>
      <Heading>{APP_NAME}</Heading>
      <Subtext>{t("app.tagline")}</Subtext>

      {hasActiveTrip ? (
        <Card>
          <Badge
            text={t(TRIP_STATUS_KEY[trip.status] ?? trip.status)}
            tone={
              trip.status === "alert_contacts_notified"
                ? "danger"
                : trip.status === "check_in_overdue"
                  ? "warning"
                  : "default"
            }
          />
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: "600", marginBottom: 4 }}>
            {t("home.toDestination", { destination: trip.destinationLabel })}
          </Text>
          <Text style={{ color: colors.textMuted, marginBottom: 12 }}>
            {t("home.sharedWith", {
              count: trip.contactIds.length,
              people: trip.contactIds.length === 1 ? t("home.person") : t("home.people"),
            })}
          </Text>
          <Button label={t("nav.openActiveTrip")} onPress={() => navigation.navigate("ActiveTrip")} />
        </Card>
      ) : (
        <Button
          label={t("nav.startTrip")}
          onPress={() => {
            if (contacts.length === 0) {
              navigation.navigate("Contacts");
            } else {
              navigation.navigate("TripSetup");
            }
          }}
        />
      )}

      <View style={{ height: 8 }} />
      <Button label={t("nav.trustedContacts")} variant="secondary" onPress={() => navigation.navigate("Contacts")} />
      <Button label={t("nav.safetyCheck")} variant="secondary" onPress={() => navigation.navigate("SafetyCheck")} />
      <Button label={t("nav.settings")} variant="secondary" onPress={() => navigation.navigate("Settings")} />
      <Button label={t("nav.help")} variant="secondary" onPress={() => navigation.navigate("Help")} />
      <Button label={t("nav.devSimulator")} variant="ghost" onPress={() => navigation.navigate("DevSimulator")} />
    </Screen>
  );
}
