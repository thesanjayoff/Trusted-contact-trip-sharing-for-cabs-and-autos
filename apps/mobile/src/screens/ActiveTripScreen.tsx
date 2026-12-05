import React, { useEffect, useState } from "react";
import { Alert, Linking, Share, Text, View } from "react-native";
import { OFFICIAL_EMERGENCY_NUMBER } from "@payana/core";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";
import { Screen, Heading, Subtext, Card, Button, Badge, colors } from "../components/ui.js";
import { useTripRuntime } from "../state/useTripRuntime.js";
import { useContactsStore } from "../state/contactsStore.js";
import { useT, useLocale } from "../i18n/useT.js";
import { TRIP_STATUS_KEY } from "../i18n/statusLabels.js";
import { tripRuntime } from "../runtime/tripRuntime.js";
import { getCurrentPosition } from "../services/locationService.js";
import { sendLocationBySms } from "../services/smsService.js";

type Props = NativeStackScreenProps<RootStackParamList, "ActiveTrip">;

function formatCountdown(ms: number): number {
  return Math.max(0, Math.ceil(ms / 1000));
}

export function ActiveTripScreen({ navigation }: Props) {
  const { trip, areYouOk, recipients } = useTripRuntime();
  const { contacts, load, loaded } = useContactsStore();
  const [now, setNow] = useState(Date.now());
  const t = useT();
  const locale = useLocale();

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
        <Heading>{t("nav.noActiveTrip")}</Heading>
        <Button label={t("nav.backToHome")} onPress={() => navigation.replace("Home")} />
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
      Alert.alert(t("activeTrip.noSmsContacts"), "");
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
      Alert.alert(t("activeTrip.smsUnavailable"), "");
    }
  }

  const isEscalated = areYouOk?.state === "escalated";
  const isPrompting = areYouOk?.state === "prompting";

  return (
    <Screen>
      <Heading>{t("home.toDestination", { destination: trip.destinationLabel })}</Heading>
      <Badge
        text={t(TRIP_STATUS_KEY[trip.status] ?? trip.status)}
        tone={trip.status === "alert_contacts_notified" ? "danger" : trip.status === "check_in_overdue" ? "warning" : "default"}
      />

      {isEscalated && (
        <Card style={{ borderColor: colors.danger, backgroundColor: "#3b1620" }}>
          <Text style={{ color: colors.danger, fontWeight: "800", fontSize: 18, marginBottom: 6 }}>{t("sos.active")}</Text>
          <Text style={{ color: colors.text, marginBottom: 12 }}>{t("sos.callReminder")}</Text>
          <Button label={t("common.call112")} variant="danger" onPress={() => Linking.openURL(`tel:${OFFICIAL_EMERGENCY_NUMBER}`)} />
          <Button
            label={t("activeTrip.imSafeEndTrip")}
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
          <Text style={{ color: colors.warning, fontWeight: "800", fontSize: 18, marginBottom: 6 }}>{t("areYouOk.title")}</Text>
          <Text style={{ color: colors.text, marginBottom: 10 }}>
            {t("areYouOk.countdown", { seconds: formatCountdown(areYouOk.promptDeadlineAt - now) })}
          </Text>
          <Button label={t("areYouOk.imOk")} onPress={() => tripRuntime.imOk()} />
          <Button label={t("areYouOk.extend")} variant="secondary" onPress={() => tripRuntime.extend(60)} />
          <Button label={t("areYouOk.needHelp")} variant="danger" onPress={() => tripRuntime.needHelp(locale)} />
        </Card>
      )}

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>{t("activeTrip.sharedWithHeading")}</Text>
        {recipients.map((r) => (
          <View key={r.recipientToken} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 }}>
            <Text style={{ color: colors.text }}>{contactNameById.get(r.contactId) ?? "—"}</Text>
            <Text style={{ color: r.leftAt ? colors.textMuted : r.acceptedAt ? colors.success : colors.warning }}>
              {r.leftAt ? t("activeTrip.left") : r.acceptedAt ? t("activeTrip.watching") : t("activeTrip.notOpenedYet")}
            </Text>
          </View>
        ))}
        <Button label={t("activeTrip.sendAgain")} variant="secondary" onPress={() => recipients[0] && shareLink(recipients[0].shareLink)} />
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>{t("activeTrip.vehicleHeading")}</Text>
        <Text style={{ color: colors.textMuted }}>
          {t(`tripSetup.vehicle.${trip.vehicle.vehicleType}`)}
          {trip.vehicle.vehicleNumber ? ` · ${trip.vehicle.vehicleNumber}` : ""}
        </Text>
      </Card>

      <Button
        label={t("activeTrip.confirmArrival")}
        onPress={() => {
          void tripRuntime.confirmArrival();
          navigation.replace("Home");
        }}
      />
      <Button label={t("activeTrip.extend30")} variant="secondary" onPress={() => tripRuntime.extendMaxDuration(30)} />
      <Button label={t("activeTrip.smsFallback")} variant="secondary" onPress={onSmsFallback} />
      <Button
        label={t("sos.trigger")}
        variant="danger"
        onPress={() => {
          void tripRuntime.manualSos();
        }}
      />
      <Button
        label={t("sharing.stopAll")}
        variant="ghost"
        onPress={() => {
          Alert.alert(t("activeTrip.stopConfirmTitle"), t("activeTrip.stopConfirmBody"), [
            { text: t("common.cancel"), style: "cancel" },
            {
              text: t("sharing.stopAll"),
              style: "destructive",
              onPress: async () => {
                await tripRuntime.stopSharingWithEveryone();
                navigation.replace("Home");
              },
            },
          ]);
        }}
      />
      <Subtext>{t("activeTrip.emergencyReminder", { number: OFFICIAL_EMERGENCY_NUMBER })}</Subtext>
    </Screen>
  );
}
