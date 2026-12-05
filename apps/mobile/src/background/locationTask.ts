import * as TaskManager from "expo-task-manager";
import type { LocationObject } from "expo-location";

export const LOCATION_TASK_NAME = "payana-background-location";

type LocationTaskHandler = (locations: LocationObject[]) => void;
let handler: LocationTaskHandler | null = null;

/** The screen/runtime that owns the active trip registers itself here. */
export function setLocationTaskHandler(next: LocationTaskHandler | null) {
  handler = next;
}

// Must be defined at module scope, before any Location.startLocationUpdatesAsync
// call, so the OS can resume it even if the JS thread was restarted while the
// app was backgrounded.
TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
  if (error) {
    // eslint-disable-next-line no-console
    console.warn("Payana Thunai location task error:", error);
    return;
  }
  const locations = (data as { locations?: LocationObject[] } | undefined)?.locations;
  if (locations && handler) {
    handler(locations);
  }
});
