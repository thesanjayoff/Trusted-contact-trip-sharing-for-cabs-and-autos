import nacl from "tweetnacl";

/**
 * Per-trip end-to-end encryption.
 *
 * Threat model summary (see /THREAT_MODEL.md for the full version):
 * - A fresh random 32-byte secret key is generated on the traveller's
 *   device for every trip and never leaves the device except inside the
 *   URL fragment of a share link (fragments are not sent to any server
 *   by browsers).
 * - Every location update is sealed with XSalsa20-Poly1305 (nacl.secretbox),
 *   an authenticated cipher: the relay (and anyone without the key) sees
 *   only ciphertext and cannot forge or read updates.
 * - Nonces are never reused: each is derived from a per-trip random prefix
 *   plus a strictly increasing counter, so two updates never share a nonce
 *   even across app restarts (the counter is persisted with the trip).
 * - Replay protection: receivers (relay for ordering, viewer for display)
 *   reject any counter they have already seen or that moves backwards.
 *   This stops a captured ciphertext from being replayed later to show a
 *   stale location as current.
 * - What this does NOT protect against: a compromised/unlocked phone, a
 *   trusted contact forwarding their link to someone else, or shoulder
 *   surfing. Encryption protects data in transit and at rest on the
 *   relay, not the endpoints holding the key.
 */

export const TRIP_KEY_BYTES = nacl.secretbox.keyLength; // 32
export const NONCE_BYTES = nacl.secretbox.nonceLength; // 24
const NONCE_PREFIX_BYTES = 16; // random per trip
const COUNTER_BYTES = NONCE_BYTES - NONCE_PREFIX_BYTES; // 8 bytes big-endian counter

export interface EncryptedEnvelope {
  /** Monotonic per-trip counter, sent in the clear for ordering/replay checks. */
  counter: number;
  /** base64 nonce (prefix + counter). */
  nonceB64: string;
  /** base64 ciphertext (includes Poly1305 tag). */
  cipherB64: string;
}

export function generateTripKey(): Uint8Array {
  return nacl.randomBytes(TRIP_KEY_BYTES);
}

export function generateNoncePrefix(): Uint8Array {
  return nacl.randomBytes(NONCE_PREFIX_BYTES);
}

function counterToBytes(counter: number): Uint8Array {
  if (counter < 0 || counter > Number.MAX_SAFE_INTEGER) {
    throw new RangeError("counter out of range");
  }
  const buf = new Uint8Array(COUNTER_BYTES);
  let n = counter;
  for (let i = COUNTER_BYTES - 1; i >= 0; i--) {
    buf[i] = n % 256;
    n = Math.floor(n / 256);
  }
  return buf;
}

function bytesToCounter(bytes: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < bytes.length; i++) {
    n = n * 256 + bytes[i];
  }
  return n;
}

function buildNonce(prefix: Uint8Array, counter: number): Uint8Array {
  const nonce = new Uint8Array(NONCE_BYTES);
  nonce.set(prefix, 0);
  nonce.set(counterToBytes(counter), NONCE_PREFIX_BYTES);
  return nonce;
}

export function encryptLocationUpdate(
  key: Uint8Array,
  noncePrefix: Uint8Array,
  counter: number,
  plaintextJson: string
): EncryptedEnvelope {
  const nonce = buildNonce(noncePrefix, counter);
  const plaintext = new TextEncoder().encode(plaintextJson);
  const box = nacl.secretbox(plaintext, nonce, key);
  return {
    counter,
    nonceB64: toBase64(nonce),
    cipherB64: toBase64(box),
  };
}

export interface DecryptResult {
  ok: boolean;
  plaintextJson?: string;
  reason?: "auth_failed" | "replay" | "bad_nonce";
}

/**
 * Decrypts one envelope. `lastSeenCounter` implements replay protection:
 * pass -1 on first call for a trip, and always pass the highest counter
 * accepted so far. Any envelope whose counter is not strictly greater is
 * rejected, even if it would decrypt successfully.
 */
export function decryptLocationUpdate(
  key: Uint8Array,
  envelope: EncryptedEnvelope,
  lastSeenCounter: number
): DecryptResult {
  if (envelope.counter <= lastSeenCounter) {
    return { ok: false, reason: "replay" };
  }
  let nonce: Uint8Array;
  let box: Uint8Array;
  try {
    nonce = fromBase64(envelope.nonceB64);
    box = fromBase64(envelope.cipherB64);
  } catch {
    return { ok: false, reason: "bad_nonce" };
  }
  if (nonce.length !== NONCE_BYTES) {
    return { ok: false, reason: "bad_nonce" };
  }
  const counterFromNonce = bytesToCounter(nonce.slice(NONCE_PREFIX_BYTES));
  if (counterFromNonce !== envelope.counter) {
    return { ok: false, reason: "bad_nonce" };
  }
  const plain = nacl.secretbox.open(box, nonce, key);
  if (!plain) {
    return { ok: false, reason: "auth_failed" };
  }
  return { ok: true, plaintextJson: new TextDecoder().decode(plain) };
}

// --- base64 helpers (work in both Node and browser/RN JS engines) ---
// Buffer is referenced via `globalThis` (not the bare global) so this file
// type-checks standalone in browser/React-Native consumers that don't pull
// in @types/node just because this module feature-detects it at runtime.

type NodeBufferLike = Uint8Array & { toString(encoding: string): string };
const nodeBuffer: { from(input: Uint8Array | string, encoding?: string): NodeBufferLike } | undefined = (
  globalThis as Record<string, unknown>
).Buffer as never;

export function toBase64(bytes: Uint8Array): string {
  if (nodeBuffer) {
    return nodeBuffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function fromBase64(b64: string): Uint8Array {
  if (nodeBuffer) {
    return new Uint8Array(nodeBuffer.from(b64, "base64"));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  return fromBase64(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
}

export function randomToken(bytes = 20): string {
  return toBase64Url(nacl.randomBytes(bytes));
}
