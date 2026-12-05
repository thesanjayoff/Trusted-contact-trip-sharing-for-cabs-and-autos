import React, { useEffect, useState } from "react";
import { Alert, Pressable, Switch, Text, TextInput, View, StyleSheet } from "react-native";
import * as Location from "expo-location";
import type { VehicleType, CheckInMode, Sensitivity, GeoPoint } from "@payana/core";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";
import { Screen, Heading, Subtext, Card, Button, colors } from "../components/ui.js";
import { useContactsStore } from "../state/contactsStore.js";
import { useSettingsStore } from "../state/settingsStore.js";
import { useT } from "../i18n/useT.js";
import { requestLocationPermissions, getCurrentPosition } from "../services/locationService.js";
import { pickPhotoForOcr, recognizeText } from "../services/ocrService.js";
import { tripRuntime } from "../runtime/tripRuntime.js";

type Props = NativeStackScreenProps<RootStackParamList, "TripSetup">;

const VEHICLES: VehicleType[] = ["cab", "auto", "shared_auto", "bus", "other"];
const SENSITIVITIES: { value: Sensitivity; labelKey: string }[] = [
  { value: "relaxed", labelKey: "tripSetup.sensitivityRelaxed" },
  { value: "balanced", labelKey: "tripSetup.sensitivityBalanced" },
  { value: "careful", labelKey: "tripSetup.sensitivityCareful" },
];

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, selected && styles.chipSelected]}>
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function Stepper({ value, onChange, step, min, max, unit }: { value: number; onChange: (v: number) => void; step: number; min: number; max: number; unit: string }) {
  return (
    <View style={styles.stepperRow}>
      <Pressable style={styles.stepperButton} onPress={() => onChange(Math.max(min, value - step))}>
        <Text style={styles.stepperButtonText}>–</Text>
      </Pressable>
      <Text style={styles.stepperValue}>
        {value} {unit}
      </Text>
      <Pressable style={styles.stepperButton} onPress={() => onChange(Math.min(max, value + step))}>
        <Text style={styles.stepperButtonText}>+</Text>
      </Pressable>
    </View>
  );
}

export function TripSetupScreen({ navigation }: Props) {
  const { contacts, load, loaded } = useContactsStore();
  const settings = useSettingsStore((s) => s.settings);
  const t = useT();

  const [destinationLabel, setDestinationLabel] = useState("");
  const [vehicleType, setVehicleType] = useState<VehicleType>("auto");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [scanning, setScanning] = useState(false);
  const [selectedContacts, setSelectedContacts] = useState<Set<string>>(new Set());
  const [sensitivity, setSensitivity] = useState<Sensitivity>(settings.sensitivity);
  const [expectedMinutes, setExpectedMinutes] = useState(30);
  const [maxDurationMinutes, setMaxDurationMinutes] = useState(settings.defaultMaxDurationMinutes);
  const [checkInMode, setCheckInMode] = useState<CheckInMode>("live_sharing");
  const [lateNightPreset, setLateNightPreset] = useState(false);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  function toggleContact(id: string) {
    setSelectedContacts((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function onScanPlate() {
    setScanning(true);
    try {
      const uri = await pickPhotoForOcr();
      if (!uri) return;
      const result = await recognizeText(uri);
      if (result.recognizedText) {
        setVehicleNumber(result.recognizedText);
      } else {
        Alert.alert(t("tripSetup.scanPlate"), "Couldn't read a plate automatically — please type it in.");
      }
    } finally {
      setScanning(false);
    }
  }

  async function onStart() {
    if (selectedContacts.size === 0) {
      Alert.alert(t("tripSetup.chooseContacts"), t("tripSetup.pickContactsFirst"));
      return;
    }
    if (!destinationLabel.trim()) {
      Alert.alert(t("tripSetup.destination"), t("tripSetup.addDestinationFirst"));
      return;
    }
    setStarting(true);
    try {
      const perms = await requestLocationPermissions();
      if (!perms.foreground) {
        Alert.alert(t("tripSetup.destination"), "Payana Thunai needs location access to share your trip.");
        return;
      }
      if (!perms.background) {
        Alert.alert(
          "Background location not granted",
          "Sharing may pause while your phone is locked or the app is closed. You can still share while the app is open."
        );
      }

      const position = await getCurrentPosition();
      const origin = {
        lat: position.coords.latitude,
        lon: position.coords.longitude,
        t: position.timestamp,
        accuracyM: position.coords.accuracy ?? undefined,
      };

      let destination: GeoPoint | undefined;
      try {
        const geocoded = await Location.geocodeAsync(destinationLabel.trim());
        if (geocoded.length > 0) {
          destination = { lat: geocoded[0].latitude, lon: geocoded[0].longitude, t: Date.now() };
        }
      } catch {
        // Geocoding is best-effort; the trip still works with a label-only
        // destination, just without geography-based arrival detection.
      }

      await tripRuntime.startTrip({
        origin,
        destinationLabel: destinationLabel.trim(),
        destination,
        vehicle: { vehicleType, vehicleNumber: vehicleNumber.trim() || undefined },
        routeOptions: [],
        checkIn: {
          mode: checkInMode,
          arriveByEpochMs: Date.now() + expectedMinutes * 60_000,
          graceMinutes: 15,
          periodicPromptMinutes: checkInMode === "private_check_in" ? 20 : undefined,
        },
        sensitivity,
        maxDurationMinutes,
        contactIds: Array.from(selectedContacts),
        lateNightPreset,
      });

      navigation.replace("ActiveTrip");
    } catch (err) {
      Alert.alert("Couldn't start sharing", err instanceof Error ? err.message : "Please check your connection and try again.");
    } finally {
      setStarting(false);
    }
  }

  return (
    <Screen>
      <Heading>{t("tripSetup.title")}</Heading>
      <Subtext>{t("tripSetup.subtitle")}</Subtext>

      <Card>
        <Text style={styles.label}>{t("tripSetup.destination")}</Text>
        <TextInput
          placeholder="e.g. Home, T Nagar, Anna Nagar"
          placeholderTextColor={colors.textMuted}
          value={destinationLabel}
          onChangeText={setDestinationLabel}
          style={styles.input}
        />
      </Card>

      <Card>
        <Text style={styles.label}>{t("tripSetup.vehicleType")}</Text>
        <View style={styles.chipRow}>
          {VEHICLES.map((v) => (
            <Chip
              key={v}
              label={t(`tripSetup.vehicle.${v}`)}
              selected={vehicleType === v}
              onPress={() => setVehicleType(v)}
            />
          ))}
        </View>
        <TextInput
          placeholder={t("tripSetup.vehicleNumber")}
          placeholderTextColor={colors.textMuted}
          value={vehicleNumber}
          onChangeText={setVehicleNumber}
          style={styles.input}
        />
        <Button label={t("tripSetup.scanPlate")} variant="secondary" disabled={scanning} onPress={onScanPlate} />
      </Card>

      <Card>
        <Text style={styles.label}>{t("tripSetup.shareWithHeading")}</Text>
        {contacts.length === 0 && <Text style={{ color: colors.textMuted, marginBottom: 8 }}>{t("tripSetup.noContactsYet")}</Text>}
        {contacts.map((c) => (
          <Pressable key={c.id} style={styles.contactRow} onPress={() => toggleContact(c.id)}>
            <View style={[styles.checkbox, selectedContacts.has(c.id) && styles.checkboxChecked]} />
            <Text style={{ color: colors.text }}>{c.displayName}</Text>
          </Pressable>
        ))}
      </Card>

      <Card>
        <Text style={styles.label}>{t("tripSetup.sensitivityHeading")}</Text>
        <View style={styles.chipRow}>
          {SENSITIVITIES.map((s) => (
            <Chip key={s.value} label={t(s.labelKey)} selected={sensitivity === s.value} onPress={() => setSensitivity(s.value)} />
          ))}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6 }}>
          <Text style={{ color: colors.text, flex: 1 }}>{t("tripSetup.lateNightPreset")}</Text>
          <Switch value={lateNightPreset} onValueChange={setLateNightPreset} />
        </View>
      </Card>

      <Card>
        <Text style={styles.label}>{t("tripSetup.expectedLength")}</Text>
        <Stepper value={expectedMinutes} onChange={setExpectedMinutes} step={5} min={5} max={180} unit="min" />
        <Text style={[styles.label, { marginTop: 14 }]}>{t("tripSetup.autoStopAfter")}</Text>
        <Stepper value={maxDurationMinutes} onChange={setMaxDurationMinutes} step={30} min={30} max={360} unit="min" />
      </Card>

      <Card>
        <Text style={styles.label}>{t("tripSetup.checkInModeHeading")}</Text>
        <View style={styles.chipRow}>
          <Chip label={t("tripSetup.liveSharingLabel")} selected={checkInMode === "live_sharing"} onPress={() => setCheckInMode("live_sharing")} />
          <Chip label={t("tripSetup.privateCheckInLabel")} selected={checkInMode === "private_check_in"} onPress={() => setCheckInMode("private_check_in")} />
        </View>
        <Text style={{ color: colors.textMuted, marginTop: 6 }}>
          {checkInMode === "live_sharing" ? t("tripSetup.liveSharingDescription") : t("tripSetup.privateCheckInDescription")}
        </Text>
      </Card>

      <Button label={starting ? t("tripSetup.startingEllipsis") : t("tripSetup.startTrip")} onPress={onStart} disabled={starting} />
      <Button label={t("common.cancel")} variant="ghost" onPress={() => navigation.goBack()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.text, fontWeight: "600", marginBottom: 8 },
  input: {
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.textMuted, fontWeight: "600" },
  chipTextSelected: { color: "#04121f" },
  contactRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  checkbox: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, borderColor: colors.border },
  checkboxChecked: { backgroundColor: colors.accent, borderColor: colors.accent },
  stepperRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 20 },
  stepperButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  stepperButtonText: { color: colors.text, fontSize: 20, fontWeight: "700" },
  stepperValue: { color: colors.text, fontSize: 16, fontWeight: "700", minWidth: 80, textAlign: "center" },
});
