import React, { useEffect, useState } from "react";
import { Alert, Linking, Share, Text, View } from "react-native";
import { OFFICIAL_EMERGENCY_NUMBER } from "@payana/core";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";
import { Screen, Heading, Subtext, Card, Button, Badge, colors } from "../components/ui.js";
import { useTripRuntime } from "../state/useTripRuntime.js";
import { useContactsStore } from "../state/contactsStore.js";
import { tripRuntime } from "../runtime/tripRuntime.js";
import { getCurrentPosition } from "../services/locationService.js";
import { sendLocationBySms } from "../services/smsService.js";

type Props = NativeStackScreenProps<RootStackParamList, "ActiveTrip">;

function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${s}s`;
}

export function ActiveTripScreen({ navigation }: Props) {
  const { trip, areYouOk, recipients } = useTripRuntime();
  const { contacts, load, loaded } = useContactsStore();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    void tripRuntime.refreshRecipients();
    const id = setInterval(() => void tripRuntime.refreshRecipients(), 20_000);
    return () => clearInterval(id);
  }, []);

  if (!trip) {
    return (
      <Screen>
        <Heading>No active trip</Heading>
        <Button label="Back to home" onPress={() => navigation.replace("Home")} />
      </Screen>
    );
  }

  const activeTrip = trip;
  const contactNameById = new Map(contacts.map((c) => [c.id, c.displayName]));
  const contactPhoneById = new Map(contacts.map((c) => [c.id, c.phoneNumber]));

  async function shareLink(link: string) {
    await Share.share({ message: link });
  }

  async function onSmsFallback() {
    const phones = recipients.map((r) => contactPhoneById.get(r.contactId)).filter((p): p is string => !!p);
    if (phones.length === 0) {
      Alert.alert("No contacts", "Add trusted contacts first.");
      return;
    }
    const pos = await getCurrentPosition();
    const result = await sendLocationBySms(
      phones,
      pos.coords.latitude,
      pos.coords.longitude,
      `${activeTrip.vehicle.vehicleType}${activeTrip.vehicle.vehicleNumber ? " " + activeTrip.vehicle.vehicleNumber : ""}`
    );
    if (result === "unavailable") {
      Alert.alert("SMS not available", "This device can't send SMS.");
    }
  }

  const isEscalated = areYouOk?.state === "escalated";
  const isPrompting = areYouOk?.state === "prompting";

  return (
    <Screen>
      <Heading>To {trip.destinationLabel}</Heading>
      <Badge
        text={trip.status}
        tone={trip.status === "alert_contacts_notified" ? "danger" : trip.status === "check_in_overdue" ? "warning" : "default"}
      />

      {isEscalated && (
        <Card style={{ borderColor: colors.danger, backgroundColor: "#3b1620" }}>
          <Text style={{ color: colors.danger, fontWeight: "800", fontSize: 18, marginBottom: 6 }}>SOS active</Text>
          <Text style={{ color: colors.text, marginBottom: 12 }}>
            Your trusted contacts have been alerted. If you're in danger, call emergency services now.
          </Text>
          <Button label={`Call ${OFFICIAL_EMERGENCY_NUMBER}`} variant="danger" onPress={() => Linking.openURL(`tel:${OFFICIAL_EMERGENCY_NUMBER}`)} />
          <Button
            label="I'm safe now — end trip"
            variant="secondary"
            onPress={() => {
              void tripRuntime.endTrip();
              navigation.replace("Home");
            }}
          />
        </Card>
      )}

      {isPrompting && areYouOk?.promptDeadlineAt && (
        <Card style={{ borderColor: colors.warning }}>
          <Text style={{ color: colors.warning, fontWeight: "800", fontSize: 18, marginBottom: 6 }}>Are you OK?</Text>
          <Text style={{ color: colors.text, marginBottom: 10 }}>
            We noticed something unusual. Respond in {formatCountdown(areYouOk.promptDeadlineAt - now)} or we'll alert
            your contacts.
          </Text>
          <Button label="I'm OK" onPress={() => tripRuntime.imOk()} />
          <Button label="Give me more time" variant="secondary" onPress={() => tripRuntime.extend(60)} />
          <Button label="I need help" variant="danger" onPress={() => tripRuntime.needHelp()} />
        </Card>
      )}

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>Shared with</Text>
        {recipients.map((r) => (
          <View key={r.recipientToken} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 }}>
            <Text style={{ color: colors.text }}>{contactNameById.get(r.contactId) ?? "Contact"}</Text>
            <Text style={{ color: r.leftAt ? colors.textMuted : r.acceptedAt ? colors.success : colors.warning }}>
              {r.leftAt ? "Left" : r.acceptedAt ? "Watching" : "Not opened yet"}
            </Text>
          </View>
        ))}
        <Button label="Send link again" variant="secondary" onPress={() => recipients[0] && shareLink(recipients[0].shareLink)} />
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>Vehicle</Text>
        <Text style={{ color: colors.textMuted }}>
          {trip.vehicle.vehicleType}
          {trip.vehicle.vehicleNumber ? ` · ${trip.vehicle.vehicleNumber}` : ""}
        </Text>
      </Card>

      <Button label="I've arrived" onPress={() => { void tripRuntime.confirmArrival(); navigation.replace("Home"); }} />
      <Button label="Extend sharing by 30 min" variant="secondary" onPress={() => tripRuntime.extendMaxDuration(30)} />
      <Button label="Send my location by SMS" variant="secondary" onPress={onSmsFallback} />
      <Button
        label="Silent SOS"
        variant="danger"
        onPress={() => {
          void tripRuntime.manualSos();
        }}
      />
      <Button
        label="Stop sharing with everyone"
        variant="ghost"
        onPress={() => {
          Alert.alert("Stop sharing?", "This ends the trip and revokes every contact's link immediately.", [
            { text: "Cancel", style: "cancel" },
            {
              text: "Stop sharing",
              style: "destructive",
              onPress: async () => {
                await tripRuntime.stopSharingWithEveryone();
                navigation.replace("Home");
              },
            },
          ]);
        }}
      />
      <Subtext>In an emergency, always call {OFFICIAL_EMERGENCY_NUMBER} first.</Subtext>
    </Screen>
  );
}
