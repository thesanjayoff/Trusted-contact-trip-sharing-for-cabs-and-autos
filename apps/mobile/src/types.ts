import type { Sensitivity } from "@payana/core";
import type { Trip, Contact, DetectionEvent, EncryptedEnvelope, AreYouOkContext } from "@payana/core";

export type StoredContact = Contact;

/** A contact's per-trip recipient slot: the relay token plus what the traveller's app knows locally. */
export interface TripRecipient {
  contactId: string;
  recipientToken: string;
  shareLink: string;
  acceptedAt?: number;
  leftAt?: number;
  ackedAt?: number;
}

/** Everything persisted locally for one trip, beyond the core Trip model. */
export interface StoredTrip {
  trip: Trip;
  shareToken: string;
  /** Secret: lives in SecureStore, not in this record's own storage bucket. */
  writeTokenRef: string;
  recipients: TripRecipient[];
  noncePrefixB64Url: string;
  sendCounter: number;
  history: DetectionEvent[];
  pendingUpdates: EncryptedEnvelope[];
  areYouOk: AreYouOkContext;
  /**
   * True once the first few real fixes have been locked in as the
   * "expected route" for deviation detection. Without a directions API,
   * there is no routed path to compare against from the start, so instead
   * the traveller's own early trail becomes the baseline once it's long
   * enough to be meaningful — see tripRuntime.ingestPoint.
   */
  learnedRouteLocked: boolean;
  /** Private check-in mode only: when the last periodic "still OK?" prompt fired. */
  lastPeriodicPromptAt?: number;
  simulated?: boolean;
}

export interface AppSettings {
  locale: "en" | "ta";
  sensitivity: Sensitivity;
  ageConfirmed: boolean;
  appLockEnabled: boolean;
  autoDialEmergencyEnabled: boolean;
  defaultMaxDurationMinutes: number;
  defaultAreYouOkCountdownSeconds: number;
  batterySaver: boolean;
  voicePromptsEnabled: boolean;
}

import type { CheckInConfig, GeoPoint, RouteOption, TripCard } from "@payana/core";

export interface StartTripInput {
  origin: GeoPoint;
  destinationLabel: string;
  destination?: GeoPoint;
  vehicle: TripCard;
  routeOptions: RouteOption[];
  selectedRouteId?: string;
  checkIn: CheckInConfig;
  sensitivity: Sensitivity;
  maxDurationMinutes: number;
  contactIds: string[];
  lateNightPreset?: boolean;
  /** True for a dev-simulator run: skips real OS background location tracking since points are fed in manually. */
  simulated?: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  locale: "en",
  sensitivity: "balanced",
  ageConfirmed: false,
  appLockEnabled: false,
  autoDialEmergencyEnabled: false,
  defaultMaxDurationMinutes: 6 * 60,
  defaultAreYouOkCountdownSeconds: 30,
  batterySaver: false,
  voicePromptsEnabled: true,
};
