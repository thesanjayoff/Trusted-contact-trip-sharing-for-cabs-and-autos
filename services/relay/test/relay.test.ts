import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { buildServer } from "../src/server.js";
import type { FastifyInstance } from "fastify";

let app: FastifyInstance;

beforeEach(async () => {
  const built = await buildServer(":memory:");
  app = built.app;
  await app.ready();
});

afterEach(async () => {
  await app.close();
});

async function createTrip(durationMinutes?: number) {
  const res = await app.inject({
    method: "POST",
    url: "/v1/trips",
    payload: { durationMinutes },
  });
  return res.json() as { shareToken: string; writeToken: string; expiresAt: number };
}

describe("relay", () => {
  it("creates a trip with unguessable, unrelated tokens", async () => {
    const a = await createTrip();
    const b = await createTrip();
    expect(a.shareToken).not.toBe(b.shareToken);
    expect(a.writeToken).not.toBe(b.writeToken);
    expect(a.shareToken).not.toBe(a.writeToken);
    expect(a.shareToken.length).toBeGreaterThan(20);
  });

  it("rejects a location post without the write token", async () => {
    const trip = await createTrip();
    const res = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/locations`,
      payload: { counter: 0, nonceB64: "x", cipherB64: "y" },
    });
    expect(res.statusCode).toBe(403);
  });

  it("accepts a valid location post and makes it visible to readers", async () => {
    const trip = await createTrip();
    const post = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/locations`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
      payload: { counter: 0, nonceB64: "nonce0", cipherB64: "cipher0" },
    });
    expect(post.statusCode).toBe(202);

    const get = await app.inject({ method: "GET", url: `/v1/trips/${trip.shareToken}/locations` });
    const body = get.json();
    expect(body.status).toBe("active");
    expect(body.points).toHaveLength(1);
    expect(body.points[0]).toMatchObject({ counter: 0, nonceB64: "nonce0", cipherB64: "cipher0" });
  });

  it("the relay never sees or stores anything but opaque ciphertext", async () => {
    const trip = await createTrip();
    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/locations`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
      payload: { counter: 0, nonceB64: "nonce0", cipherB64: "totally-opaque-ciphertext" },
    });
    const get = await app.inject({ method: "GET", url: `/v1/trips/${trip.shareToken}/locations` });
    const raw = get.body;
    expect(raw).not.toContain("lat");
    expect(raw).not.toContain("lon");
  });

  it("rejects a replayed or out-of-order counter", async () => {
    const trip = await createTrip();
    const headers = { authorization: `Bearer ${trip.writeToken}` };
    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/locations`,
      headers,
      payload: { counter: 5, nonceB64: "n5", cipherB64: "c5" },
    });
    const replay = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/locations`,
      headers,
      payload: { counter: 5, nonceB64: "n5", cipherB64: "c5" },
    });
    expect(replay.statusCode).toBe(409);
    const older = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/locations`,
      headers,
      payload: { counter: 2, nonceB64: "n2", cipherB64: "c2" },
    });
    expect(older.statusCode).toBe(409);
  });

  it("instantly stops sharing and deletes location history on revoke", async () => {
    const trip = await createTrip();
    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/locations`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
      payload: { counter: 0, nonceB64: "n", cipherB64: "c" },
    });

    const revoke = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/revoke`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
    });
    expect(revoke.statusCode).toBe(200);

    const status = await app.inject({ method: "GET", url: `/v1/trips/${trip.shareToken}` });
    expect(status.json().status).toBe("revoked");

    const locations = await app.inject({ method: "GET", url: `/v1/trips/${trip.shareToken}/locations` });
    expect(locations.json().points).toHaveLength(0);

    // further writes are rejected once revoked
    const postAfter = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/locations`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
      payload: { counter: 1, nonceB64: "n", cipherB64: "c" },
    });
    expect(postAfter.statusCode).toBe(410);
  });

  it("rejects writes to someone else's trip even with a well-formed bearer token", async () => {
    const tripA = await createTrip();
    const tripB = await createTrip();
    const res = await app.inject({
      method: "POST",
      url: `/v1/trips/${tripA.shareToken}/locations`,
      headers: { authorization: `Bearer ${tripB.writeToken}` },
      payload: { counter: 0, nonceB64: "n", cipherB64: "c" },
    });
    expect(res.statusCode).toBe(403);
  });

  it("404s for an unknown share token", async () => {
    const res = await app.inject({ method: "GET", url: "/v1/trips/does-not-exist" });
    expect(res.statusCode).toBe(404);
  });

  it("clamps requested duration to the absolute server-side ceiling", async () => {
    const trip = await createTrip(999_999);
    const status = await app.inject({ method: "GET", url: `/v1/trips/${trip.shareToken}` });
    const body = status.json();
    const hours = (body.expiresAt - trip.expiresAt + body.expiresAt) / 1; // sanity no-op
    expect(body.expiresAt).toBe(trip.expiresAt);
    expect(trip.expiresAt - Date.now()).toBeLessThanOrEqual(24 * 60 * 60_000 + 5_000);
  });

  it("extend moves expiry forward but not past the absolute ceiling", async () => {
    const trip = await createTrip(60);
    const extend = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/extend`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
      payload: { extraMinutes: 30 },
    });
    const body = extend.json();
    expect(body.expiresAt).toBeGreaterThan(trip.expiresAt);

    const hugeExtend = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/extend`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
      payload: { extraMinutes: 999_999 },
    });
    const hugeBody = hugeExtend.json();
    expect(hugeBody.expiresAt - Date.now()).toBeLessThanOrEqual(24 * 60 * 60_000 + 5_000);
  });

  it("marks a trip ended and deletes its locations", async () => {
    const trip = await createTrip();
    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/locations`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
      payload: { counter: 0, nonceB64: "n", cipherB64: "c" },
    });
    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/end`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
    });
    const status = await app.inject({ method: "GET", url: `/v1/trips/${trip.shareToken}` });
    expect(status.json().status).toBe("ended");
    const locations = await app.inject({ method: "GET", url: `/v1/trips/${trip.shareToken}/locations` });
    expect(locations.json().points).toHaveLength(0);
  });

  it("tracks per-recipient accept/leave/ack without ever learning who they are", async () => {
    const trip = await createTrip();
    const create = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/recipients`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
    });
    expect(create.statusCode).toBe(201);
    const { recipientToken } = create.json();

    const listBefore = await app.inject({
      method: "GET",
      url: `/v1/trips/${trip.shareToken}/recipients`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
    });
    expect(listBefore.json().recipients).toHaveLength(1);
    expect(listBefore.json().recipients[0].acceptedAt).toBeNull();

    const accept = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/recipients/${recipientToken}/accept`,
    });
    expect(accept.statusCode).toBe(200);

    const ack = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/recipients/${recipientToken}/ack`,
    });
    expect(ack.statusCode).toBe(200);

    const listAfter = await app.inject({
      method: "GET",
      url: `/v1/trips/${trip.shareToken}/recipients`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
    });
    const row = listAfter.json().recipients[0];
    expect(row.acceptedAt).not.toBeNull();
    expect(row.ackedAt).not.toBeNull();
    expect(row.leftAt).toBeNull();
    // never asked for, and the schema has nowhere to put, a name/label
    expect(JSON.stringify(row)).not.toMatch(/label|name/i);

    const leave = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/recipients/${recipientToken}/leave`,
    });
    expect(leave.statusCode).toBe(200);
    const listFinal = await app.inject({
      method: "GET",
      url: `/v1/trips/${trip.shareToken}/recipients`,
      headers: { authorization: `Bearer ${trip.writeToken}` },
    });
    expect(listFinal.json().recipients[0].leftAt).not.toBeNull();
  });

  it("rejects creating a recipient without the traveller's write token", async () => {
    const trip = await createTrip();
    const res = await app.inject({ method: "POST", url: `/v1/trips/${trip.shareToken}/recipients` });
    expect(res.statusCode).toBe(403);
  });

  it("404s accept/leave/ack for an unknown recipient token", async () => {
    const trip = await createTrip();
    const res = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.shareToken}/recipients/does-not-exist/accept`,
    });
    expect(res.statusCode).toBe(404);
  });

  it("rejects malformed tile coordinates on the tile proxy", async () => {
    const res = await app.inject({ method: "GET", url: "/tiles/not-a-number/1/1.png" });
    expect(res.statusCode).toBe(400);
  });

  it("healthz responds ok", async () => {
    const res = await app.inject({ method: "GET", url: "/healthz" });
    expect(res.json()).toEqual({ ok: true });
  });
});
