import * as Location from "expo-location";
import { LOCATION_TASK_NAME } from "../background/locationTask.js";

export interface LocationSamplingProfile {
  timeIntervalMs: number;
  distanceIntervalM: number;
}

export const SAMPLING_NORMAL: LocationSamplingProfile = { timeIntervalMs: 15_000, distanceIntervalM: 25 };
export const SAMPLING_BATTERY_SAVER: LocationSamplingProfile = { timeIntervalMs: 45_000, distanceIntervalM: 60 };
/** Used briefly right after a deviation/stop is first suspected, for a faster read before alerting. */
export const SAMPLING_ALERT_CHECK: LocationSamplingProfile = { timeIntervalMs: 5_000, distanceIntervalM: 10 };

export async function requestLocationPermissions(): Promise<{
  foreground: boolean;
  background: boolean;
}> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== "granted") return { foreground: false, background: false };
  const bg = await Location.requestBackgroundPermissionsAsync();
  return { foreground: true, background: bg.status === "granted" };
}

export async function startBackgroundTracking(profile: LocationSamplingProfile): Promise<void> {
  const already = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME).catch(() => false);
  if (already) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
  }
  await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: profile.timeIntervalMs,
    distanceInterval: profile.distanceIntervalM,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: "Payana Thunai",
      notificationBody: "Sharing your trip location — tap the app to stop.",
    },
  });
}

export async function stopBackgroundTracking(): Promise<void> {
  const started = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME).catch(() => false);
  if (started) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
  }
}

export async function getCurrentPosition() {
  return Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
}
