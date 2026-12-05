import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildServer } from "../src/server.js";
import {
  generateTripKey,
  generateNoncePrefix,
  encryptLocationUpdate,
  decryptLocationUpdate,
  encodeTripUpdate,
  decodeTripUpdate,
  linkPartsFromKeyBytes,
  buildShareLink,
  parseShareLink,
  keyBytesFromLink,
  type TripUpdatePayload,
} from "@payana/core";

/**
 * Exercises the full pipeline a real trip goes through: the traveller's
 * app encrypts a location+status update, the relay stores and serves only
 * ciphertext, and a contact's viewer (simulated here with the same core
 * functions the real web viewer uses) decrypts and reconstructs it.
 */

let app: FastifyInstance;

beforeEach(async () => {
  const built = await buildServer(":memory:");
  app = built.app;
  await app.ready();
});

afterEach(async () => {
  await app.close();
});

describe("end-to-end trip flow", () => {
  it("lets a contact decrypt exactly what the traveller sent, and nothing more", async () => {
    // 1. Traveller's app creates a trip and a recipient slot for one contact.
    const createRes = await app.inject({ method: "POST", url: "/v1/trips", payload: { durationMinutes: 60 } });
    const trip = createRes.json() as { shareToken: string; writeToken: string; expiresAt: number };

    const recipientRes = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/recipients`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
    });
    const { recipientToken } = recipientRes.json() as { recipientToken: string };

    // 2. Traveller's app builds the share link (key never touches the relay).
    const tripKey = generateTripKey();
    const noncePrefix = generateNoncePrefix();
    const linkParts = linkPartsFromKeyBytes(trip.shareToken, recipientToken, tripKey, noncePrefix);
    const shareLink = buildShareLink("https://viewer.example.com", linkParts);

    // 3. Traveller's app encrypts and posts a location update.
    const payload: TripUpdatePayload = {
      v: 1,
      lat: 13.0827,
      lon: 80.2754,
      t: Date.now(),
      status: "active",
      destinationLabel: "Tambaram",
      vehicle: { vehicleType: "auto", vehicleNumber: "TN01AB1234", driverName: "Kumar" },
      sharingExpiresAt: trip.expiresAt,
      batteryPercent: 72,
      trail: [{ lat: 13.08, lon: 80.27, t: Date.now() - 10_000 }],
    };
    const envelope = encryptLocationUpdate(tripKey, noncePrefix, 0, encodeTripUpdate(payload));
    const postRes = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/locations`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
      payload: { counter: envelope.counter, nonceB64: envelope.nonceB64, cipherB64: envelope.cipherB64 },
    });
    expect(postRes.statusCode).toBe(202);

    // 4. Contact opens the link: parse it, accept, then poll and decrypt — exactly what
    //    apps/web-viewer's main.ts does.
    const parsedLink = parseShareLink(shareLink)!;
    expect(parsedLink.shareToken).toBe(trip.shareToken);
    const { key } = keyBytesFromLink(parsedLink);

    const acceptRes = await app.inject({
      method: "POST",
      url: `/v1/trips/${parsedLink.shareToken}/recipients/${parsedLink.recipientToken}/accept`,
    });
    expect(acceptRes.statusCode).toBe(200);

    const statusRes = await app.inject({ method: "GET", url: `/v1/trips/${parsedLink.shareToken}` });
    expect(statusRes.json().status).toBe("active");

    const locationsRes = await app.inject({
      method: "GET",
      url: `/v1/trips/${parsedLink.shareToken}/locations?since=-1`,
    });
    const { points } = locationsRes.json() as { points: { counter: number; nonceB64: string; cipherB64: string }[] };
    expect(points).toHaveLength(1);

    const decrypted = decryptLocationUpdate(key, points[0], -1);
    expect(decrypted.ok).toBe(true);
    const decoded = decodeTripUpdate(decrypted.plaintextJson!);
    expect(decoded).toEqual(payload);

    // 5. The traveller's app can see the contact accepted.
    const recipientsRes = await app.inject({
      method: "GET",
      url: `/v1/trips/${trip.shareToken}/recipients`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
    });
    const [recipientStatus] = recipientsRes.json().recipients;
    expect(recipientStatus.acceptedAt).not.toBeNull();

    // 6. Traveller ends the trip: the contact's next poll shows "ended" and no history.
    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/end`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
    });
    const statusAfterEnd = await app.inject({ method: "GET", url: `/v1/trips/${parsedLink.shareToken}` });
    expect(statusAfterEnd.json().status).toBe("ended");
    const locationsAfterEnd = await app.inject({
      method: "GET",
      url: `/v1/trips/${parsedLink.shareToken}/locations?since=-1`,
    });
    expect(locationsAfterEnd.json().points).toHaveLength(0);
  });

  it("a contact without the key sees only ciphertext, never the trip", async () => {
    const createRes = await app.inject({ method: "POST", url: "/v1/trips", payload: {} });
    const trip = createRes.json() as { shareToken: string; writeToken: string };
    const tripKey = generateTripKey();
    const noncePrefix = generateNoncePrefix();
    const payload: TripUpdatePayload = {
      v: 1,
      lat: 13.0,
      lon: 80.0,
      t: Date.now(),
      status: "active",
      destinationLabel: "Secret Destination",
      vehicle: { vehicleType: "cab" },
      sharingExpiresAt: Date.now() + 60_000,
    };
    const envelope = encryptLocationUpdate(tripKey, noncePrefix, 0, encodeTripUpdate(payload));
    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/locations`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
      payload: { counter: envelope.counter, nonceB64: envelope.nonceB64, cipherB64: envelope.cipherB64 },
    });

    const locationsRes = await app.inject({ method: "GET", url: `/v1/trips/${trip.shareToken}/locations` });
    const raw = locationsRes.body;
    expect(raw).not.toContain("Secret Destination");
    expect(raw).not.toContain("13");

    // Decrypting with the wrong key fails cleanly.
    const wrongKey = generateTripKey();
    const [{ counter, nonceB64, cipherB64 }] = locationsRes.json().points;
    const attempt = decryptLocationUpdate(wrongKey, { counter, nonceB64, cipherB64 }, -1);
    expect(attempt.ok).toBe(false);
  });
});
