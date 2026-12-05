import * as Notifications from "expo-notifications";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import { APP_NAME } from "@payana/core";

/**
 * All the places the app must make an active share impossible to miss:
 * a persistent, non-dismissable-feeling notification while sharing is on
 * (Principle 2 — no hidden mode), a loud "Are you OK?" prompt, and a
 * visible "SOS active" state. None of these can be silently suppressed by
 * design; muting is scoped to viewer/contact notifications, never to the
 * traveller's own sharing indicator.
 */

const SHARING_CHANNEL_ID = "payana-sharing";
const ALERT_CHANNEL_ID = "payana-alerts";
const SHARING_NOTIFICATION_ID = "payana-sharing-indicator";

export async function initNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(SHARING_CHANNEL_ID, {
      name: "Active trip sharing",
      importance: Notifications.AndroidImportance.LOW,
      sound: null,
    });
    await Notifications.setNotificationChannelAsync(ALERT_CHANNEL_ID, {
      name: "Safety alerts",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 400, 200, 400],
      sound: "default",
    });
  }

  await Notifications.requestPermissionsAsync();
}

export async function showSharingIndicator(contactCount: number, destinationLabel: string) {
  await Notifications.setNotificationChannelAsync?.(SHARING_CHANNEL_ID, {
    name: "Active trip sharing",
    importance: Notifications.AndroidImportance.LOW,
  });
  await Notifications.scheduleNotificationAsync({
    identifier: SHARING_NOTIFICATION_ID,
    content: {
      title: `${APP_NAME} — sharing active`,
      body: `Sharing your trip to ${destinationLabel} with ${contactCount} ${contactCount === 1 ? "person" : "people"}. Tap to stop.`,
      sticky: true,
      autoDismiss: false,
      ...(Platform.OS === "android" ? { channelId: SHARING_CHANNEL_ID } : {}),
    },
    trigger: null,
  });
}

export async function hideSharingIndicator() {
  await Notifications.dismissNotificationAsync(SHARING_NOTIFICATION_ID);
}

export async function showAreYouOkPrompt(reasonText: string) {
  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Are you OK?",
      body: reasonText,
      ...(Platform.OS === "android" ? { channelId: ALERT_CHANNEL_ID } : {}),
    },
    trigger: null,
  });
}

export async function showEscalatedNotification(silent: boolean) {
  if (!silent) {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  }
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "SOS active",
      body: "Your trusted contacts have been alerted. Call 112 if you're in danger.",
      sound: silent ? false : "default",
      ...(Platform.OS === "android" ? { channelId: ALERT_CHANNEL_ID } : {}),
    },
    trigger: null,
  });
}

export async function showOverdueNotification(destinationLabel: string) {
  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Check-in overdue",
      body: `You haven't checked in for your trip to ${destinationLabel}.`,
      ...(Platform.OS === "android" ? { channelId: ALERT_CHANNEL_ID } : {}),
    },
    trigger: null,
  });
}
