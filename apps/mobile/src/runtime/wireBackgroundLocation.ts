import type { LocationObject } from "expo-location";
import { setLocationTaskHandler } from "../background/locationTask.js";
import { tripRuntime } from "./tripRuntime.js";
import { useSettingsStore } from "../state/settingsStore.js";

/**
 * Connects the always-defined background location task to the trip
 * runtime. Call once near app startup. When iOS/Android restarts the JS
 * context headlessly to deliver a background location update, this module
 * re-runs from scratch and the settings store falls back to its English
 * default — a known limitation of headless execution, not a crash risk.
 */
export function wireBackgroundLocation() {
  setLocationTaskHandler((locations: LocationObject[]) => {
    const locale = useSettingsStore.getState().settings.locale;
    for (const loc of locations) {
      void tripRuntime.ingestPoint(
        {
          lat: loc.coords.latitude,
          lon: loc.coords.longitude,
          t: loc.timestamp,
          accuracyM: loc.coords.accuracy ?? undefined,
          speedMps: loc.coords.speed ?? undefined,
        },
        locale
      );
    }
  });
}
