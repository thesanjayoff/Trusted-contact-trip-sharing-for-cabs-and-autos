import type { Sensitivity } from "../config/appConfig.js";

export type VehicleType = "cab" | "auto" | "shared_auto" | "bus" | "other";

export interface GeoPoint {
  lat: number;
  lon: number;
  /** Unix ms timestamp this fix was recorded at. */
  t: number;
  /** GPS accuracy in meters, if known. */
  accuracyM?: number;
  /** Instantaneous speed in m/s, if known. */
  speedMps?: number;
}

export interface RouteOption {
  id: string;
  points: GeoPoint[];
  distanceMeters: number;
  durationSeconds: number;
  /** True once the traveller has explicitly accepted this as the route being taken. */
  accepted?: boolean;
  source: "primary" | "alternative" | "driver_suggested" | "learned";
}

export interface TripCard {
  vehicleType: VehicleType;
  vehicleNumber?: string;
  driverName?: string;
  fare?: number;
  currency?: string;
  /** Local path to an on-device vehicle-plate photo, never uploaded. */
  vehiclePhotoLocalUri?: string;
  notes?: string;
}

export type CheckInMode = "live_sharing" | "private_check_in";

export interface CheckInConfig {
  mode: CheckInMode;
  arriveByEpochMs?: number;
  graceMinutes: number;
  periodicPromptMinutes?: number;
}

export type TripStatus =
  | "setup"
  | "active"
  | "awaiting_are_you_ok"
  | "alert_contacts_notified"
  | "arrived_safely"
  | "check_in_overdue"
  | "ended_by_traveller"
  | "expired";

export interface Contact {
  id: string;
  displayName: string;
  /** Phone number, kept locally only, never uploaded to the relay. */
  phoneNumber: string;
  acceptedAt?: number;
  leftAt?: number;
  mutedAt?: number;
}

export interface Trip {
  id: string;
  createdAt: number;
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
  status: TripStatus;
  startedAt?: number;
  endedAt?: number;
  /** Trip-level symmetric key (base64), generated on-device, never sent to relay. */
  tripKeyB64: string;
  /** Opaque high-entropy id relay uses to route ciphertext; safe to share, not secret. */
  shareToken: string;
  lateNightPreset?: boolean;
}

export type AlertReason =
  | "route_deviation"
  | "unexpected_stop"
  | "speed_anomaly"
  | "direction_away"
  | "signal_loss"
  | "trip_overrun"
  | "missed_check_in"
  | "manual_sos"
  | "low_battery";

export interface DetectionEvent {
  reason: AlertReason;
  at: number;
  details: string;
  /** Point the detector was evaluating when it fired, if applicable. */
  point?: GeoPoint;
  severity: "info" | "warning" | "critical";
}
