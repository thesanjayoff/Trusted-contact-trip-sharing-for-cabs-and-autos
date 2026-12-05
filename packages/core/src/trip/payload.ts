import type { TripCard, TripStatus, AlertReason, VehicleType } from "./types.js";

/**
 * The plaintext JSON that gets encrypted into every location update
 * envelope (see crypto/tripCrypto.ts). This is the entire contract between
 * the mobile app (producer) and the web viewer / companion app (consumers)
 * — the relay only ever sees this after encryption, as opaque ciphertext.
 *
 * Kept deliberately flat and small: it's sent on every update (roughly
 * every 5-30s while sharing is active), so duplicating the trip card here
 * is simpler than a separate "manifest" channel, at the cost of a little
 * redundancy.
 */
export interface TripUpdatePayload {
  v: 1;
  lat: number;
  lon: number;
  t: number;
  accuracyM?: number;
  speedMps?: number;
  batteryPercent?: number;
  status: TripStatus;
  destinationLabel: string;
  vehicle: TripCard;
  /** ms epoch; viewer shows "sharing ends in..." from this. */
  sharingExpiresAt: number;
  /** Estimated arrival, if known. */
  etaEpochMs?: number;
  /** Set only while an alert is active and unresolved. */
  activeAlert?: {
    reason: AlertReason;
    message: string;
    at: number;
  };
  /** Trail of recent points for the map, oldest first, capped client-side. */
  trail?: { lat: number; lon: number; t: number }[];
  /** Traveller's own choice to expose these to contacts for a one-tap call; omit to withhold. */
  travellerDisplayName?: string;
  travellerPhoneForContacts?: string;
}

export function encodeTripUpdate(payload: TripUpdatePayload): string {
  return JSON.stringify(payload);
}

export function decodeTripUpdate(json: string): TripUpdatePayload | null {
  try {
    const obj = JSON.parse(json);
    if (
      typeof obj !== "object" ||
      obj === null ||
      obj.v !== 1 ||
      typeof obj.lat !== "number" ||
      typeof obj.lon !== "number" ||
      typeof obj.t !== "number" ||
      typeof obj.status !== "string" ||
      typeof obj.destinationLabel !== "string" ||
      typeof obj.sharingExpiresAt !== "number"
    ) {
      return null;
    }
    return obj as TripUpdatePayload;
  } catch {
    return null;
  }
}

export const VEHICLE_ICONS: Record<VehicleType, string> = {
  cab: "🚕",
  auto: "🛺",
  shared_auto: "🛺",
  bus: "🚌",
  other: "📍",
};
