const RELAY_BASE_URL: string = import.meta.env.VITE_RELAY_BASE_URL ?? "http://localhost:8787";

export interface TripStatusResponse {
  status: "active" | "ended" | "revoked" | "expired";
  createdAt: number;
  expiresAt: number;
}

export interface LocationPoint {
  counter: number;
  nonceB64: string;
  cipherB64: string;
}

export interface LocationsResponse {
  status: TripStatusResponse["status"];
  expiresAt: number;
  points: LocationPoint[];
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${RELAY_BASE_URL}${path}`);
  if (!res.ok) throw new Error(`relay ${path} -> ${res.status}`);
  return res.json() as Promise<T>;
}

async function postJson(path: string): Promise<void> {
  const res = await fetch(`${RELAY_BASE_URL}${path}`, { method: "POST" });
  if (!res.ok) throw new Error(`relay ${path} -> ${res.status}`);
}

export function getTripStatus(shareToken: string): Promise<TripStatusResponse> {
  return getJson(`/v1/trips/${encodeURIComponent(shareToken)}`);
}

export function getLocationsSince(shareToken: string, sinceCounter: number): Promise<LocationsResponse> {
  return getJson(`/v1/trips/${encodeURIComponent(shareToken)}/locations?since=${sinceCounter}`);
}

export function acceptRecipient(shareToken: string, recipientToken: string): Promise<void> {
  return postJson(`/v1/trips/${encodeURIComponent(shareToken)}/recipients/${encodeURIComponent(recipientToken)}/accept`);
}

export function leaveRecipient(shareToken: string, recipientToken: string): Promise<void> {
  return postJson(`/v1/trips/${encodeURIComponent(shareToken)}/recipients/${encodeURIComponent(recipientToken)}/leave`);
}

export function ackRecipient(shareToken: string, recipientToken: string): Promise<void> {
  return postJson(`/v1/trips/${encodeURIComponent(shareToken)}/recipients/${encodeURIComponent(recipientToken)}/ack`);
}

export function tileUrlTemplate(): string {
  return `${RELAY_BASE_URL}/tiles/{z}/{x}/{y}.png`;
}
