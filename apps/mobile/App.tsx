import "./src/background/locationTask.js";
import React, { useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { NavigationContainer } from "@react-navigation/native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { RootNavigator } from "./src/navigation/RootNavigator.js";
import { useSettingsStore } from "./src/state/settingsStore.js";
import { useContactsStore } from "./src/state/contactsStore.js";
import { initNotifications } from "./src/services/notificationService.js";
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

  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <RootNavigator initialRouteName={settings.ageConfirmed ? "Home" : "Onboarding"} />
      </NavigationContainer>
      <StatusBar style="light" />
    </SafeAreaProvider>
  );
}
