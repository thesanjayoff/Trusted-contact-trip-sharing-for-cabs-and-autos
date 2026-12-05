import type { FastifyInstance } from "fastify";
import type { RelayStore } from "./store.js";
import { CONFIG } from "./config.js";

function bearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer (.+)$/);
  return match ? match[1] : null;
}

export function registerRoutes(app: FastifyInstance, store: RelayStore) {
  app.post("/v1/trips", async (req, reply) => {
    const body = (req.body ?? {}) as { durationMinutes?: number };
    const durationMinutes = body.durationMinutes ?? CONFIG.defaultDurationMinutes;
    if (typeof durationMinutes !== "number" || !Number.isFinite(durationMinutes)) {
      return reply.code(400).send({ error: "invalid_duration" });
    }
    const result = store.createTrip(durationMinutes);
    return reply.code(201).send(result);
  });

  app.post<{ Params: { shareToken: string } }>(
    "/v1/trips/:shareToken/locations",
    {
      config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      const trip = store.getTrip(req.params.shareToken);
      if (!trip) return reply.code(404).send({ error: "not_found" });
      const token = bearerToken(req.headers.authorization);
      if (!token || !store.verifyWriteToken(trip, token)) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const body = req.body as { counter?: number; nonceB64?: string; cipherB64?: string };
      if (
        typeof body.counter !== "number" ||
        typeof body.nonceB64 !== "string" ||
        typeof body.cipherB64 !== "string"
      ) {
        return reply.code(400).send({ error: "invalid_envelope" });
      }
      const result = store.appendLocation(req.params.shareToken, {
        counter: body.counter,
        nonceB64: body.nonceB64,
        cipherB64: body.cipherB64,
      });
      if (!result.ok) {
        const code = result.reason === "replay" ? 409 : 410;
        return reply.code(code).send({ error: result.reason });
      }
      return reply.code(202).send({ ok: true });
    }
  );

  app.get<{ Params: { shareToken: string } }>("/v1/trips/:shareToken", async (req, reply) => {
    const trip = store.getTrip(req.params.shareToken);
    if (!trip) return reply.code(404).send({ error: "not_found" });
    return reply.send({
      status: store.getEffectiveStatus(trip),
      createdAt: trip.created_at,
      expiresAt: trip.expires_at,
    });
  });

  app.get<{ Params: { shareToken: string }; Querystring: { since?: string } }>(
    "/v1/trips/:shareToken/locations",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      const trip = store.getTrip(req.params.shareToken);
      if (!trip) return reply.code(404).send({ error: "not_found" });
      const status = store.getEffectiveStatus(trip);
      const since = Number(req.query.since ?? -1);
      const points = status === "active" ? store.getLocationsSince(req.params.shareToken, since) : [];
      return reply.send({ status, expiresAt: trip.expires_at, points });
    }
  );

  app.post<{ Params: { shareToken: string } }>("/v1/trips/:shareToken/revoke", async (req, reply) => {
    const trip = store.getTrip(req.params.shareToken);
    if (!trip) return reply.code(404).send({ error: "not_found" });
    const token = bearerToken(req.headers.authorization);
    if (!token || !store.verifyWriteToken(trip, token)) {
      return reply.code(403).send({ error: "forbidden" });
    }
    store.setStatus(req.params.shareToken, "revoked");
    return reply.send({ ok: true });
  });

  app.post<{ Params: { shareToken: string } }>("/v1/trips/:shareToken/end", async (req, reply) => {
    const trip = store.getTrip(req.params.shareToken);
    if (!trip) return reply.code(404).send({ error: "not_found" });
    const token = bearerToken(req.headers.authorization);
    if (!token || !store.verifyWriteToken(trip, token)) {
      return reply.code(403).send({ error: "forbidden" });
    }
    store.setStatus(req.params.shareToken, "ended");
    return reply.send({ ok: true });
  });

  app.post<{ Params: { shareToken: string } }>(
    "/v1/trips/:shareToken/extend",
    async (req, reply) => {
      const trip = store.getTrip(req.params.shareToken);
      if (!trip) return reply.code(404).send({ error: "not_found" });
      const token = bearerToken(req.headers.authorization);
      if (!token || !store.verifyWriteToken(trip, token)) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const body = (req.body ?? {}) as { extraMinutes?: number };
      const extraMinutes = body.extraMinutes ?? 30;
      const expiresAt = store.extend(trip, extraMinutes);
      return reply.send({ ok: true, expiresAt });
    }
  );

  // --- recipients: per-contact accept/leave/ack, so the traveller can see
  // exactly who currently has access (Principle 4), without the relay ever
  // learning who that contact is (no name/label is ever sent here).

  app.post<{ Params: { shareToken: string } }>(
    "/v1/trips/:shareToken/recipients",
    async (req, reply) => {
      const trip = store.getTrip(req.params.shareToken);
      if (!trip) return reply.code(404).send({ error: "not_found" });
      const token = bearerToken(req.headers.authorization);
      if (!token || !store.verifyWriteToken(trip, token)) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const result = store.addRecipient(req.params.shareToken);
      return reply.code(201).send(result);
    }
  );

  app.get<{ Params: { shareToken: string } }>(
    "/v1/trips/:shareToken/recipients",
    async (req, reply) => {
      const trip = store.getTrip(req.params.shareToken);
      if (!trip) return reply.code(404).send({ error: "not_found" });
      const token = bearerToken(req.headers.authorization);
      if (!token || !store.verifyWriteToken(trip, token)) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const recipients = store.listRecipients(req.params.shareToken).map((r) => ({
        recipientToken: r.recipient_token,
        acceptedAt: r.accepted_at,
        leftAt: r.left_at,
        ackedAt: r.acked_at,
      }));
      return reply.send({ recipients });
    }
  );

  app.post<{ Params: { shareToken: string; recipientToken: string } }>(
    "/v1/trips/:shareToken/recipients/:recipientToken/accept",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const recipient = store.getRecipient(req.params.shareToken, req.params.recipientToken);
      if (!recipient) return reply.code(404).send({ error: "not_found" });
      store.markRecipientAccepted(req.params.shareToken, req.params.recipientToken);
      return reply.send({ ok: true });
    }
  );

  app.post<{ Params: { shareToken: string; recipientToken: string } }>(
    "/v1/trips/:shareToken/recipients/:recipientToken/leave",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const recipient = store.getRecipient(req.params.shareToken, req.params.recipientToken);
      if (!recipient) return reply.code(404).send({ error: "not_found" });
      store.markRecipientLeft(req.params.shareToken, req.params.recipientToken);
      return reply.send({ ok: true });
    }
  );

  app.post<{ Params: { shareToken: string; recipientToken: string } }>(
    "/v1/trips/:shareToken/recipients/:recipientToken/ack",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const recipient = store.getRecipient(req.params.shareToken, req.params.recipientToken);
      if (!recipient) return reply.code(404).send({ error: "not_found" });
      store.markRecipientAck(req.params.shareToken, req.params.recipientToken);
      return reply.send({ ok: true });
    }
  );

  app.get("/healthz", async () => ({ ok: true }));
}
