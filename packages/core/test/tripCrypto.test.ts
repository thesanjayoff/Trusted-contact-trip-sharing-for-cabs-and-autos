import { describe, it, expect } from "vitest";
import {
  generateTripKey,
  generateNoncePrefix,
  encryptLocationUpdate,
  decryptLocationUpdate,
} from "../src/crypto/tripCrypto.js";

describe("tripCrypto", () => {
  it("round-trips a location update", () => {
    const key = generateTripKey();
    const prefix = generateNoncePrefix();
    const plaintext = JSON.stringify({ lat: 13.08, lon: 80.27, t: 1000 });

    const envelope = encryptLocationUpdate(key, prefix, 0, plaintext);
    const result = decryptLocationUpdate(key, envelope, -1);

    expect(result.ok).toBe(true);
    expect(result.plaintextJson).toBe(plaintext);
  });

  it("rejects decryption with the wrong key", () => {
    const key = generateTripKey();
    const wrongKey = generateTripKey();
    const prefix = generateNoncePrefix();
    const envelope = encryptLocationUpdate(key, prefix, 0, "{}");

    const result = decryptLocationUpdate(wrongKey, envelope, -1);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("auth_failed");
  });

  it("rejects a replayed (already-seen) counter", () => {
    const key = generateTripKey();
    const prefix = generateNoncePrefix();
    const envelope = encryptLocationUpdate(key, prefix, 5, "{}");

    const result = decryptLocationUpdate(key, envelope, 5); // lastSeen == this counter
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("replay");
  });

  it("rejects an out-of-order (older) counter even if previously unseen", () => {
    const key = generateTripKey();
    const prefix = generateNoncePrefix();
    const envelope = encryptLocationUpdate(key, prefix, 3, "{}");

    const result = decryptLocationUpdate(key, envelope, 10); // we've already seen counter 10
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("replay");
  });

  it("accepts strictly increasing counters in sequence", () => {
    const key = generateTripKey();
    const prefix = generateNoncePrefix();
    let lastSeen = -1;
    for (let i = 0; i < 5; i++) {
      const envelope = encryptLocationUpdate(key, prefix, i, `{"i":${i}}`);
      const result = decryptLocationUpdate(key, envelope, lastSeen);
      expect(result.ok).toBe(true);
      lastSeen = envelope.counter;
    }
  });

  it("never reuses a nonce across many sequential updates", () => {
    const key = generateTripKey();
    const prefix = generateNoncePrefix();
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const envelope = encryptLocationUpdate(key, prefix, i, "{}");
      expect(seen.has(envelope.nonceB64)).toBe(false);
      seen.add(envelope.nonceB64);
    }
  });

  it("detects tampering with ciphertext", () => {
    const key = generateTripKey();
    const prefix = generateNoncePrefix();
    const envelope = encryptLocationUpdate(key, prefix, 0, "{}");
    const tampered = { ...envelope, cipherB64: envelope.cipherB64.slice(0, -4) + "abcd" };
    const result = decryptLocationUpdate(key, tampered, -1);
    expect(result.ok).toBe(false);
  });
});
