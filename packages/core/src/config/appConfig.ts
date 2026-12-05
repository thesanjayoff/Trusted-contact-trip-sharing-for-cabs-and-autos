/**
 * Single source of truth for the product name and other brand-level
 * constants. Change APP_NAME here to rename the app everywhere
 * (mobile app, web viewer, relay responses, notifications, SMS text).
 */
export const APP_NAME = "Payana Thunai";

/** Short form used in SMS/notification text where space is tight. */
export const APP_NAME_SHORT = "Payana Thunai";

export const OFFICIAL_EMERGENCY_NUMBER = "112";

export const SUPPORTED_LOCALES = ["en", "ta"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

export const MIN_AGE_YEARS = 18;

export const DEFAULTS = {
  /** Maximum duration a single share can run before it force-expires. */
  maxShareDurationMinutes: 6 * 60,
  /** "Are you OK?" prompt countdown before escalating to contacts. */
  areYouOkCountdownSeconds: 30,
  /** Grace period added to an "arrive by" time before it's overdue. */
  arrivalGraceMinutes: 15,
  /** How long a stop must last before it's flagged (balanced sensitivity). */
  unexpectedStopMinutes: 7,
  /** How far (meters) off the expected route counts as deviation (balanced). */
  routeDeviationMeters: 400,
  /** How long no GPS fix must persist before "no signal" is raised. */
  signalLossSeconds: 90,
  /** Longer grace in known dead zones (tunnels, subways, flyovers). */
  signalLossDeadZoneSeconds: 240,
  /** Periodic reminder interval while sharing is active. */
  sharingReminderMinutes: 20,
} as const;

export type Sensitivity = "relaxed" | "balanced" | "careful";
