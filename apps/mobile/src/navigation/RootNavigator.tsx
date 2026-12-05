import React from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import type { RootStackParamList } from "./types.js";
import { OnboardingScreen } from "../screens/OnboardingScreen.js";
import { HomeScreen } from "../screens/HomeScreen.js";
import { ContactsScreen } from "../screens/ContactsScreen.js";
import { TripSetupScreen } from "../screens/TripSetupScreen.js";
import { ActiveTripScreen } from "../screens/ActiveTripScreen.js";
import { SafetyCheckScreen } from "../screens/SafetyCheckScreen.js";
import { SettingsScreen } from "../screens/SettingsScreen.js";
import { DevSimulatorScreen } from "../screens/DevSimulatorScreen.js";
import { HelpScreen } from "../screens/HelpScreen.js";
import { colors } from "../components/ui.js";

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator({ initialRouteName }: { initialRouteName: keyof RootStackParamList }) {
  return (
    <Stack.Navigator
      initialRouteName={initialRouteName}
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="Onboarding" component={OnboardingScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Contacts" component={ContactsScreen} options={{ title: "Trusted contacts" }} />
      <Stack.Screen name="TripSetup" component={TripSetupScreen} options={{ title: "Start a trip" }} />
      <Stack.Screen name="ActiveTrip" component={ActiveTripScreen} options={{ title: "Active trip" }} />
      <Stack.Screen name="SafetyCheck" component={SafetyCheckScreen} options={{ title: "Safety check" }} />
      <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: "Settings" }} />
      <Stack.Screen name="DevSimulator" component={DevSimulatorScreen} options={{ title: "Dev simulator" }} />
      <Stack.Screen name="Help" component={HelpScreen} options={{ title: "Help" }} />
    </Stack.Navigator>
  );
}
