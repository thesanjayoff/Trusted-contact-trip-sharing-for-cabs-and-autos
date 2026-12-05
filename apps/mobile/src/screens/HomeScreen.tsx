import React, { useEffect } from "react";
import { Text, View } from "react-native";
import { APP_NAME } from "@payana/core";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";
import { Screen, Heading, Subtext, Card, Button, Badge, colors } from "../components/ui.js";
import { useTripRuntime } from "../state/useTripRuntime.js";
import { useContactsStore } from "../state/contactsStore.js";

type Props = NativeStackScreenProps<RootStackParamList, "Home">;

const STATUS_LABEL: Record<string, string> = {
  active: "Sharing — on route",
  awaiting_are_you_ok: "Are you OK?",
  alert_contacts_notified: "SOS — contacts alerted",
  arrived_safely: "Arrived safely",
  check_in_overdue: "Check-in overdue",
};

export function HomeScreen({ navigation }: Props) {
  const { trip } = useTripRuntime();
  const { contacts, load, loaded } = useContactsStore();

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const hasActiveTrip = trip && !["ended_by_traveller", "expired"].includes(trip.status);

  return (
    <Screen>
      <Heading>{APP_NAME}</Heading>
      <Subtext>Share your trip, on your terms. Every share expires, and you can stop it any time.</Subtext>

      {hasActiveTrip ? (
        <Card>
          <Badge
            text={STATUS_LABEL[trip.status] ?? trip.status}
            tone={
              trip.status === "alert_contacts_notified"
                ? "danger"
                : trip.status === "check_in_overdue"
                  ? "warning"
                  : "default"
            }
          />
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: "600", marginBottom: 4 }}>
            To {trip.destinationLabel}
          </Text>
          <Text style={{ color: colors.textMuted, marginBottom: 12 }}>
            Shared with {trip.contactIds.length} {trip.contactIds.length === 1 ? "person" : "people"}
          </Text>
          <Button label="Open active trip" onPress={() => navigation.navigate("ActiveTrip")} />
        </Card>
      ) : (
        <Button
          label="Start a trip"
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
      <Button label="Trusted contacts" variant="secondary" onPress={() => navigation.navigate("Contacts")} />
      <Button label="Safety check" variant="secondary" onPress={() => navigation.navigate("SafetyCheck")} />
      <Button label="Settings" variant="secondary" onPress={() => navigation.navigate("Settings")} />
      <Button label="Help & Call 112" variant="secondary" onPress={() => navigation.navigate("Help")} />
      <Button label="Dev simulator" variant="ghost" onPress={() => navigation.navigate("DevSimulator")} />
    </Screen>
  );
}
