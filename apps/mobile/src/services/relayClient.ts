import Constants from "expo-constants";
import type { EncryptedEnvelope } from "@payana/core";

const RELAY_BASE_URL: string =
  (Constants.expoConfig?.extra as Record<string, string> | undefined)?.relayBaseUrl ??
  "http://localhost:8787";

async function postJson<T>(path: string, body?: unknown, token?: string): Promise<T> {
  const res = await fetch(`${RELAY_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    throw new Error(`relay ${path} failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

async function getJson<T>(path: string, token?: string): Promise<T> {
  const res = await fetch(`${RELAY_BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!res.ok) {
    throw new Error(`relay ${path} failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function createRelayTrip(durationMinutes: number) {
  return postJson<{ shareToken: string; writeToken: string; expiresAt: number }>("/v1/trips", {
    durationMinutes,
  });
}

export function addRelayRecipient(shareToken: string, writeToken: string) {
  return postJson<{ recipientToken: string }>(
    `/v1/trips/${encodeURIComponent(shareToken)}/recipients`,
    undefined,
    writeToken
  );
}

export function listRelayRecipients(shareToken: string, writeToken: string) {
  return getJson<{
    recipients: { recipientToken: string; acceptedAt: number | null; leftAt: number | null; ackedAt: number | null }[];
  }>(`/v1/trips/${encodeURIComponent(shareToken)}/recipients`, writeToken);
}

export function postLocationUpdate(shareToken: string, writeToken: string, envelope: EncryptedEnvelope) {
  return postJson<{ ok: true }>(
    `/v1/trips/${encodeURIComponent(shareToken)}/locations`,
    { counter: envelope.counter, nonceB64: envelope.nonceB64, cipherB64: envelope.cipherB64 },
    writeToken
  );
}

export function revokeRelayTrip(shareToken: string, writeToken: string) {
  return postJson<{ ok: true }>(`/v1/trips/${encodeURIComponent(shareToken)}/revoke`, undefined, writeToken);
}

export function endRelayTrip(shareToken: string, writeToken: string) {
  return postJson<{ ok: true }>(`/v1/trips/${encodeURIComponent(shareToken)}/end`, undefined, writeToken);
}

export function extendRelayTrip(shareToken: string, writeToken: string, extraMinutes: number) {
  return postJson<{ ok: true; expiresAt: number }>(
    `/v1/trips/${encodeURIComponent(shareToken)}/extend`,
    { extraMinutes },
    writeToken
  );
}

export function getViewerBaseUrl(): string {
  return (
    (Constants.expoConfig?.extra as Record<string, string> | undefined)?.viewerBaseUrl ??
    "http://localhost:5173"
  );
}
