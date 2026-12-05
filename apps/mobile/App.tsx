import "./src/background/locationTask.js";
import React, { useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { NavigationContainer } from "@react-navigation/native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { RootNavigator } from "./src/navigation/RootNavigator.js";
import { LockScreen } from "./src/screens/LockScreen.js";
import { useSettingsStore } from "./src/state/settingsStore.js";
import { useContactsStore } from "./src/state/contactsStore.js";
import { initNotifications } from "./src/services/notificationService.js";
import { isAppLockAvailable } from "./src/services/appLockService.js";
import { wireBackgroundLocation } from "./src/runtime/wireBackgroundLocation.js";
import { tripRuntime } from "./src/runtime/tripRuntime.js";
import { getActiveTrip } from "./src/storage/appStorage.js";
import { colors } from "./src/components/ui.js";
import { View } from "react-native";

const TICK_INTERVAL_MS = 20_000;

export default function App() {
  const { load: loadSettings, settings, loaded: settingsLoaded } = useSettingsStore();
  const loadContacts = useContactsStore((s) => s.load);
  const [ready, setReady] = useState(false);
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    (async () => {
      wireBackgroundLocation();
      await initNotifications().catch(() => {});
      await loadSettings();
      await loadContacts();
      const active = await getActiveTrip();
      if (active) {
        await tripRuntime.loadTrip(active.trip.id);
      }
      setReady(true);
    })();
  }, [loadSettings, loadContacts]);

  useEffect(() => {
    const id = setInterval(() => {
      void tripRuntime.tick(Date.now(), settings.locale);
    }, TICK_INTERVAL_MS);
    return () => clearInterval(id);
  }, [settings.locale]);

  if (!ready || !settingsLoaded) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }

  if (settings.appLockEnabled && !unlocked) {
    return (
      <SafeAreaProvider>
        <AppLockGate onUnlocked={() => setUnlocked(true)} />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <RootNavigator initialRouteName={settings.ageConfirmed ? "Home" : "Onboarding"} />
      </NavigationContainer>
      <StatusBar style="light" />
    </SafeAreaProvider>
  );
}

/**
 * Gate that only actually blocks when the device has biometrics/passcode
 * enrolled to check against — otherwise there's nothing to authenticate
 * with, so it lets the app through rather than locking someone out for a
 * capability their device doesn't have (the LockScreen explains why in
 * that case, see settings.appLockUnavailable).
 */
function AppLockGate({ onUnlocked }: { onUnlocked: () => void }) {
  const [checked, setChecked] = useState(false);
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    isAppLockAvailable().then((ok) => {
      setAvailable(ok);
      setChecked(true);
      if (!ok) onUnlocked();
    });
  }, [onUnlocked]);

  if (!checked || !available) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }
  return <LockScreen onUnlocked={onUnlocked} />;
}
