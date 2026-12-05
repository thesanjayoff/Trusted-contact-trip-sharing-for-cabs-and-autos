import type { ExpoConfig } from "expo/config";
import { APP_NAME } from "@payana/core";

/**
 * App identity (name, icon, permissions strings) is driven from the single
 * APP_NAME constant in @payana/core, so renaming the product means editing
 * one file, not hunting through native config.
 */
const config: ExpoConfig = {
  name: APP_NAME,
  slug: "payana-thunai",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  scheme: "payanathunai",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "org.payanathunai.app",
    infoPlist: {
      NSLocationWhenInUseUsageDescription: `${APP_NAME} needs your location only while you share a trip, to show your trusted contacts where you are.`,
      NSLocationAlwaysAndWhenInUseUsageDescription: `${APP_NAME} needs background location so sharing keeps working while your phone is locked during a trip. This only happens while you have an active trip share, and you always see a visible indicator.`,
      UIBackgroundModes: ["location"],
      NSFaceIDUsageDescription: `${APP_NAME} uses Face ID to unlock the app when you turn on App Lock in Settings.`,
    },
  },
  android: {
    package: "org.payanathunai.app",
    adaptiveIcon: {
      backgroundColor: "#0f172a",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    permissions: [
      "ACCESS_COARSE_LOCATION",
      "ACCESS_FINE_LOCATION",
      "ACCESS_BACKGROUND_LOCATION",
      "FOREGROUND_SERVICE",
      "FOREGROUND_SERVICE_LOCATION",
      "POST_NOTIFICATIONS",
      "VIBRATE",
    ],
  },
  web: {
    favicon: "./assets/favicon.png",
  },
  plugins: [
    [
      "expo-location",
      {
        locationAlwaysAndWhenInUsePermission: `${APP_NAME} needs background location so sharing keeps working while your phone is locked during a trip.`,
        isAndroidForegroundServiceEnabled: true,
        isAndroidBackgroundLocationEnabled: true,
      },
    ],
  ],
  extra: {
    appName: APP_NAME,
    relayBaseUrl: process.env.PAYANA_RELAY_BASE_URL ?? "http://localhost:8787",
    viewerBaseUrl: process.env.PAYANA_VIEWER_BASE_URL ?? "http://localhost:5173",
  },
};

export default config;
