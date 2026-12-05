import type { DatabaseSync } from "node:sqlite";
import { randomToken } from "@payana/core";
import { CONFIG } from "./config.js";

export type TripStatus = "active" | "ended" | "revoked" | "expired";

export interface TripRow {
  share_token: string;
  write_token: string;
  created_at: number;
  expires_at: number;
  status: TripStatus;
  last_counter: number;
}

export interface LocationEnvelope {
  counter: number;
  nonceB64: string;
  cipherB64: string;
}

export interface RecipientRow {
  share_token: string;
  recipient_token: string;
  created_at: number;
  accepted_at: number | null;
  left_at: number | null;
  acked_at: number | null;
}

export class RelayStore {
  constructor(private db: DatabaseSync) {}

  createTrip(durationMinutes: number): { shareToken: string; writeToken: string; expiresAt: number } {
    const clamped = Math.min(Math.max(1, durationMinutes), CONFIG.absoluteMaxDurationMinutes);
    const shareToken = randomToken(20);
    const writeToken = randomToken(24);
    const now = Date.now();
    const expiresAt = now + clamped * 60_000;
    this.db
      .prepare(
        `INSERT INTO trips (share_token, write_token, created_at, expires_at, status, last_counter)
         VALUES (?, ?, ?, ?, 'active', -1)`
      )
      .run(shareToken, writeToken, now, expiresAt);
    return { shareToken, writeToken, expiresAt };
  }

  getTrip(shareToken: string): TripRow | undefined {
    return this.db.prepare(`SELECT * FROM trips WHERE share_token = ?`).get(shareToken) as
      | TripRow
      | undefined;
  }

  /** Returns the effective status, lazily marking a trip "expired" if its time has passed. */
  getEffectiveStatus(trip: TripRow): TripStatus {
    if (trip.status === "active" && Date.now() > trip.expires_at) return "expired";
    return trip.status;
  }

  verifyWriteToken(trip: TripRow, token: string): boolean {
    return timingSafeEqual(trip.write_token, token);
  }

  appendLocation(
    shareToken: string,
    envelope: LocationEnvelope
  ): { ok: true } | { ok: false; reason: "not_active" | "replay" } {
    const trip = this.getTrip(shareToken);
    if (!trip || this.getEffectiveStatus(trip) !== "active") {
      return { ok: false, reason: "not_active" };
    }
    if (envelope.counter <= trip.last_counter) {
      return { ok: false, reason: "replay" };
    }
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO locations (share_token, counter, nonce_b64, cipher_b64, received_at) VALUES (?, ?, ?, ?, ?)`
      )
      .run(shareToken, envelope.counter, envelope.nonceB64, envelope.cipherB64, now);
    this.db.prepare(`UPDATE trips SET last_counter = ? WHERE share_token = ?`).run(envelope.counter, shareToken);
    this.pruneTrail(shareToken);
    return { ok: true };
  }

  private pruneTrail(shareToken: string) {
    this.db
      .prepare(
        `DELETE FROM locations WHERE share_token = ? AND counter NOT IN (
           SELECT counter FROM locations WHERE share_token = ? ORDER BY counter DESC LIMIT ?
         )`
      )
      .run(shareToken, shareToken, CONFIG.maxTrailPoints);
  }

  getLocationsSince(shareToken: string, sinceCounter: number): LocationEnvelope[] {
    const rows = this.db
      .prepare(
        `SELECT counter, nonce_b64, cipher_b64 FROM locations WHERE share_token = ? AND counter > ? ORDER BY counter ASC`
      )
      .all(shareToken, sinceCounter) as { counter: number; nonce_b64: string; cipher_b64: string }[];
    return rows.map((r) => ({ counter: r.counter, nonceB64: r.nonce_b64, cipherB64: r.cipher_b64 }));
  }

  setStatus(shareToken: string, status: TripStatus) {
    this.db.prepare(`UPDATE trips SET status = ? WHERE share_token = ?`).run(status, shareToken);
    if (status !== "active") {
      this.deleteLocations(shareToken);
    }
  }

  deleteLocations(shareToken: string) {
    this.db.prepare(`DELETE FROM locations WHERE share_token = ?`).run(shareToken);
  }

  addRecipient(shareToken: string): { recipientToken: string } {
    const recipientToken = randomToken(16);
    this.db
      .prepare(`INSERT INTO recipients (share_token, recipient_token, created_at) VALUES (?, ?, ?)`)
      .run(shareToken, recipientToken, Date.now());
    return { recipientToken };
  }

  getRecipient(shareToken: string, recipientToken: string): RecipientRow | undefined {
    return this.db
      .prepare(`SELECT * FROM recipients WHERE share_token = ? AND recipient_token = ?`)
      .get(shareToken, recipientToken) as RecipientRow | undefined;
  }

  listRecipients(shareToken: string): RecipientRow[] {
    return this.db
      .prepare(`SELECT * FROM recipients WHERE share_token = ? ORDER BY created_at ASC`)
      .all(shareToken) as unknown as RecipientRow[];
  }

  markRecipientAccepted(shareToken: string, recipientToken: string) {
    this.db
      .prepare(
        `UPDATE recipients SET accepted_at = ? WHERE share_token = ? AND recipient_token = ? AND accepted_at IS NULL`
      )
      .run(Date.now(), shareToken, recipientToken);
  }

  markRecipientLeft(shareToken: string, recipientToken: string) {
    this.db
      .prepare(`UPDATE recipients SET left_at = ? WHERE share_token = ? AND recipient_token = ?`)
      .run(Date.now(), shareToken, recipientToken);
  }

  markRecipientAck(shareToken: string, recipientToken: string) {
    this.db
      .prepare(`UPDATE recipients SET acked_at = ? WHERE share_token = ? AND recipient_token = ?`)
      .run(Date.now(), shareToken, recipientToken);
  }

  private deleteRecipients(shareToken: string) {
    this.db.prepare(`DELETE FROM recipients WHERE share_token = ?`).run(shareToken);
  }

  /** Extends expiry, still capped at the absolute server-side ceiling from creation time. */
  extend(trip: TripRow, extraMinutes: number): number {
    const ceiling = trip.created_at + CONFIG.absoluteMaxDurationMinutes * 60_000;
    const newExpiry = Math.min(trip.expires_at + extraMinutes * 60_000, ceiling);
    this.db.prepare(`UPDATE trips SET expires_at = ? WHERE share_token = ?`).run(newExpiry, trip.share_token);
    return newExpiry;
  }

  /** Deletes everything for trips whose expiry has passed, or that have been
   *  non-active for a short grace period. Call periodically. */
  sweepExpired(): number {
    const now = Date.now();
    const expired = this.db
      .prepare(`SELECT share_token FROM trips WHERE status = 'active' AND expires_at < ?`)
      .all(now) as { share_token: string }[];
    for (const row of expired) {
      this.setStatus(row.share_token, "expired");
    }
    // Hard delete trip rows (not just their locations) a while after they stop being active,
    // so the relay doesn't accumulate even metadata for old trips.
    const cutoff = now - 24 * 60 * 60_000;
    const toHardDelete = this.db
      .prepare(`SELECT share_token FROM trips WHERE status != 'active' AND expires_at < ?`)
      .all(cutoff) as { share_token: string }[];
    for (const row of toHardDelete) {
      this.deleteRecipients(row.share_token);
    }
    this.db.prepare(`DELETE FROM trips WHERE status != 'active' AND expires_at < ?`).run(cutoff);
    return expired.length;
  }
}

/** Avoids leaking token validity via timing differences on comparison. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
