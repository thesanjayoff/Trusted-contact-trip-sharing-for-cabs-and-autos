import React, { useEffect, useState } from "react";
import { Alert, Pressable, Switch, Text, TextInput, View, StyleSheet } from "react-native";
import * as Location from "expo-location";
import type { VehicleType, CheckInMode, Sensitivity, GeoPoint } from "@payana/core";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";
import { Screen, Heading, Subtext, Card, Button, colors } from "../components/ui.js";
import { useContactsStore } from "../state/contactsStore.js";
import { useSettingsStore } from "../state/settingsStore.js";
import { requestLocationPermissions, getCurrentPosition } from "../services/locationService.js";
import { tripRuntime } from "../runtime/tripRuntime.js";

type Props = NativeStackScreenProps<RootStackParamList, "TripSetup">;

const VEHICLES: { type: VehicleType; label: string }[] = [
  { type: "cab", label: "Cab" },
  { type: "auto", label: "Auto" },
  { type: "shared_auto", label: "Shared auto" },
  { type: "bus", label: "Bus" },
  { type: "other", label: "Other" },
];

const SENSITIVITIES: { value: Sensitivity; label: string }[] = [
  { value: "relaxed", label: "Relaxed" },
  { value: "balanced", label: "Balanced" },
  { value: "careful", label: "Careful" },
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

  const [destinationLabel, setDestinationLabel] = useState("");
  const [vehicleType, setVehicleType] = useState<VehicleType>("auto");
  const [vehicleNumber, setVehicleNumber] = useState("");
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

  async function onStart() {
    if (selectedContacts.size === 0) {
      Alert.alert("Pick at least one contact", "Choose who should be able to see this trip.");
      return;
    }
    if (!destinationLabel.trim()) {
      Alert.alert("Add a destination", "A short label like \"Home\" or \"T Nagar\" is enough.");
      return;
    }
    setStarting(true);
    try {
      const perms = await requestLocationPermissions();
      if (!perms.foreground) {
        Alert.alert("Location needed", "Payana Thunai needs location access to share your trip.");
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
      <Heading>Start a trip</Heading>
      <Subtext>This creates a fresh, encrypted share link for each contact you pick. Nothing is shared until you tap Start.</Subtext>

      <Card>
        <Text style={styles.label}>Destination</Text>
        <TextInput
          placeholder="e.g. Home, T Nagar, Anna Nagar"
          placeholderTextColor={colors.textMuted}
          value={destinationLabel}
          onChangeText={setDestinationLabel}
          style={styles.input}
        />
      </Card>

      <Card>
        <Text style={styles.label}>Vehicle</Text>
        <View style={styles.chipRow}>
          {VEHICLES.map((v) => (
            <Chip key={v.type} label={v.label} selected={vehicleType === v.type} onPress={() => setVehicleType(v.type)} />
          ))}
        </View>
        <TextInput
          placeholder="Vehicle number (optional)"
          placeholderTextColor={colors.textMuted}
          value={vehicleNumber}
          onChangeText={setVehicleNumber}
          style={styles.input}
        />
      </Card>

      <Card>
        <Text style={styles.label}>Share with</Text>
        {contacts.length === 0 && (
          <Text style={{ color: colors.textMuted, marginBottom: 8 }}>
            No contacts yet — add one from the home screen first.
          </Text>
        )}
        {contacts.map((c) => (
          <Pressable key={c.id} style={styles.contactRow} onPress={() => toggleContact(c.id)}>
            <View style={[styles.checkbox, selectedContacts.has(c.id) && styles.checkboxChecked]} />
            <Text style={{ color: colors.text }}>{c.displayName}</Text>
          </Pressable>
        ))}
      </Card>

      <Card>
        <Text style={styles.label}>How closely should we watch?</Text>
        <View style={styles.chipRow}>
          {SENSITIVITIES.map((s) => (
            <Chip key={s.value} label={s.label} selected={sensitivity === s.value} onPress={() => setSensitivity(s.value)} />
          ))}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6 }}>
          <Text style={{ color: colors.text, flex: 1 }}>Late-night mode (more sensitive)</Text>
          <Switch value={lateNightPreset} onValueChange={setLateNightPreset} />
        </View>
      </Card>

      <Card>
        <Text style={styles.label}>Expected trip length</Text>
        <Stepper value={expectedMinutes} onChange={setExpectedMinutes} step={5} min={5} max={180} unit="min" />
        <Text style={[styles.label, { marginTop: 14 }]}>Stop sharing automatically after</Text>
        <Stepper value={maxDurationMinutes} onChange={setMaxDurationMinutes} step={30} min={30} max={360} unit="min" />
      </Card>

      <Card>
        <Text style={styles.label}>Check-in mode</Text>
        <View style={styles.chipRow}>
          <Chip label="Live sharing" selected={checkInMode === "live_sharing"} onPress={() => setCheckInMode("live_sharing")} />
          <Chip label="Private check-in" selected={checkInMode === "private_check_in"} onPress={() => setCheckInMode("private_check_in")} />
        </View>
        <Text style={{ color: colors.textMuted, marginTop: 6 }}>
          {checkInMode === "live_sharing"
            ? "Contacts see your live location until the trip ends."
            : "Contacts see nothing live — only an alert if you miss a periodic check-in or go overdue."}
        </Text>
      </Card>

      <Button label={starting ? "Starting…" : "Start sharing"} onPress={onStart} disabled={starting} />
      <Button label="Cancel" variant="ghost" onPress={() => navigation.goBack()} />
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
