import {
  TripMonitor,
  THRESHOLDS_BY_SENSITIVITY,
  applyLateNightPreset,
  createAreYouOkContext,
  reduceAreYouOk,
  isPromptExpired,
  generateTripKey,
  generateNoncePrefix,
  encryptLocationUpdate,
  encodeTripUpdate,
  randomToken,
  toBase64Url,
  fromBase64Url,
  buildShareLink,
  linkPartsFromKeyBytes,
  t,
  type GeoPoint,
  type DetectionEvent,
  type Trip,
  type TripStatus,
  type TripUpdatePayload,
  type AreYouOkContext,
  type Locale,
} from "@payana/core";
import type { StartTripInput, StoredTrip, TripRecipient } from "../types.js";
import { getTrip, saveTrip, deleteTrip as deleteStoredTrip, getSettings } from "../storage/appStorage.js";
import { saveTripSecret, getTripSecret, deleteTripSecrets } from "../storage/secrets.js";
import {
  createRelayTrip,
  addRelayRecipient,
  listRelayRecipients,
  postLocationUpdate,
  revokeRelayTrip,
  endRelayTrip,
  extendRelayTrip,
  getViewerBaseUrl,
} from "../services/relayClient.js";
import { startBackgroundTracking, stopBackgroundTracking, SAMPLING_NORMAL, SAMPLING_BATTERY_SAVER } from "../services/locationService.js";
import {
  showSharingIndicator,
  hideSharingIndicator,
  showAreYouOkPrompt,
  showEscalatedNotification,
  showOverdueNotification,
} from "../services/notificationService.js";
import { speak } from "../services/voiceService.js";

export interface RuntimeSnapshot {
  trip: Trip | null;
  areYouOk: AreYouOkContext | null;
  recipients: TripRecipient[];
  lastEvent: DetectionEvent | null;
  history: DetectionEvent[];
  overdueNotified: boolean;
}

type Listener = (snapshot: RuntimeSnapshot) => void;

/**
 * The single orchestrator tying together: the on-device TripMonitor, the
 * "Are you OK?" state machine, local persistence, the relay client, and
 * notifications. Both real GPS fixes (via the background location task)
 * and simulated ones (via the dev simulator) are fed in through the same
 * `ingestPoint`, so the exact same logic runs in both cases.
 */
class TripRuntime {
  private stored: StoredTrip | null = null;
  private monitor: TripMonitor | null = null;
  private tripKey: Uint8Array | null = null;
  private noncePrefix: Uint8Array | null = null;
  private writeToken: string | null = null;
  private listeners = new Set<Listener>();
  private overdueNotified = false;
  private lastEvent: DetectionEvent | null = null;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    const snapshot = this.getSnapshot();
    for (const fn of this.listeners) fn(snapshot);
  }

  getSnapshot(): RuntimeSnapshot {
    return {
      trip: this.stored?.trip ?? null,
      areYouOk: this.stored?.areYouOk ?? null,
      recipients: this.stored?.recipients ?? [],
      lastEvent: this.lastEvent,
      history: this.stored?.history ?? [],
      overdueNotified: this.overdueNotified,
    };
  }

  async resume(): Promise<void> {
    // Re-attach to a trip that was active when the app was last closed.
    const settings = await getSettings();
    void settings;
  }

  async startTrip(input: StartTripInput): Promise<Trip> {
    const tripKey = generateTripKey();
    const noncePrefix = generateNoncePrefix();
    const relayTrip = await createRelayTrip(input.maxDurationMinutes);

    const recipients: TripRecipient[] = [];
    for (const contactId of input.contactIds) {
      const { recipientToken } = await addRelayRecipient(relayTrip.shareToken, relayTrip.writeToken);
      const linkParts = linkPartsFromKeyBytes(relayTrip.shareToken, recipientToken, tripKey, noncePrefix);
      const shareLink = buildShareLink(getViewerBaseUrl(), linkParts);
      recipients.push({ contactId, recipientToken, shareLink });
    }

    const trip: Trip = {
      id: randomToken(12),
      createdAt: Date.now(),
      origin: input.origin,
      destinationLabel: input.destinationLabel,
      destination: input.destination,
      vehicle: input.vehicle,
      routeOptions: input.routeOptions,
      selectedRouteId: input.selectedRouteId,
      checkIn: input.checkIn,
      sensitivity: input.sensitivity,
      maxDurationMinutes: input.maxDurationMinutes,
      contactIds: input.contactIds,
      status: "active",
      startedAt: Date.now(),
      tripKeyB64: toBase64Url(tripKey),
      shareToken: relayTrip.shareToken,
      lateNightPreset: input.lateNightPreset,
    };

    const stored: StoredTrip = {
      trip,
      shareToken: relayTrip.shareToken,
      writeTokenRef: trip.id,
      recipients,
      noncePrefixB64Url: toBase64Url(noncePrefix),
      sendCounter: 0,
      history: [],
      pendingUpdates: [],
      areYouOk: createAreYouOkContext(30),
      learnedRouteLocked: input.routeOptions.length > 0,
      simulated: input.simulated,
    };

    await saveTripSecret(trip.id, "writeToken", relayTrip.writeToken);
    await saveTripSecret(trip.id, "tripKey", stored.trip.tripKeyB64);
    await saveTripSecret(trip.id, "noncePrefix", stored.noncePrefixB64Url);
    await saveTrip(stored);

    this.stored = stored;
    this.tripKey = tripKey;
    this.noncePrefix = noncePrefix;
    this.writeToken = relayTrip.writeToken;

    let thresholds = THRESHOLDS_BY_SENSITIVITY[input.sensitivity];
    if (input.lateNightPreset) thresholds = applyLateNightPreset(thresholds);
    const acceptedRoute = input.routeOptions.find((r) => r.id === input.selectedRouteId) ?? input.routeOptions[0];
    this.monitor = new TripMonitor({
      thresholds,
      acceptedRoute,
      destination: input.destination,
      arriveByEpochMs: input.checkIn.arriveByEpochMs,
    });

    if (!input.simulated) {
      const settings = await getSettings();
      await startBackgroundTracking(settings.batterySaver ? SAMPLING_BATTERY_SAVER : SAMPLING_NORMAL);
    }
    await showSharingIndicator(input.contactIds.length, input.destinationLabel);
    this.emit();
    return trip;
  }

  async loadTrip(tripId: string): Promise<void> {
    const stored = await getTrip(tripId);
    if (!stored) return;
    const tripKeyB64 = await getTripSecret(tripId, "tripKey");
    const noncePrefixB64 = await getTripSecret(tripId, "noncePrefix");
    const writeToken = await getTripSecret(tripId, "writeToken");
    if (!tripKeyB64 || !noncePrefixB64 || !writeToken) return;

    this.stored = stored;
    this.tripKey = fromBase64Url(tripKeyB64);
    this.noncePrefix = fromBase64Url(noncePrefixB64);
    this.writeToken = writeToken;

    let thresholds = THRESHOLDS_BY_SENSITIVITY[stored.trip.sensitivity];
    if (stored.trip.lateNightPreset) thresholds = applyLateNightPreset(thresholds);
    const acceptedRoute =
      stored.trip.routeOptions.find((r) => r.id === stored.trip.selectedRouteId) ?? stored.trip.routeOptions[0];
    this.monitor = new TripMonitor({
      thresholds,
      acceptedRoute,
      destination: stored.trip.destination,
      arriveByEpochMs: stored.trip.checkIn.arriveByEpochMs,
    });
    this.emit();
  }

  private async persist() {
    if (this.stored) await saveTrip(this.stored);
  }

  private reasonText(reason: string, locale: Locale): string {
    return t(locale, `areYouOk.reasons.${reason}`);
  }

  private static readonly LEARNED_ROUTE_MIN_POINTS = 4;

  /**
   * Without a directions API there is no pre-computed road path to check
   * fixes against. Instead, once enough of the traveller's own early trail
   * has come in, that trail is locked in as the accepted route — later
   * deviation detection is then "did this trip leave the path it itself
   * established," which still catches a real detour or vehicle swap
   * without needing map data.
   */
  private maybeLockLearnedRoute() {
    if (!this.stored || !this.monitor || this.stored.learnedRouteLocked) return;
    const history = this.monitor.getHistory();
    if (history.length < TripRuntime.LEARNED_ROUTE_MIN_POINTS) return;
    const route = {
      id: "learned",
      points: history.slice(),
      distanceMeters: 0,
      durationSeconds: 0,
      source: "learned" as const,
      accepted: true,
    };
    this.stored.trip.routeOptions = [route];
    this.stored.trip.selectedRouteId = route.id;
    this.stored.learnedRouteLocked = true;
    this.monitor.updateAcceptedRoute(route);
  }

  async ingestPoint(point: GeoPoint, locale: Locale = "en"): Promise<void> {
    if (!this.stored || !this.monitor) return;
    const events = this.monitor.ingestPoint(point);
    this.maybeLockLearnedRoute();
    await this.handleEvents(events, locale);

    if (this.stored.trip.status === "active" && this.monitor.checkArrival(point.t)) {
      await this.markArrived();
    }

    await this.publishUpdate(point);
    await this.flushPending();
    await this.persist();
    this.emit();
  }

  async tick(nowMs: number, locale: Locale = "en"): Promise<void> {
    if (!this.stored || !this.monitor) return;
    const events = this.monitor.tick(nowMs);
    await this.handleEvents(events, locale);

    if (isPromptExpired(this.stored.areYouOk, nowMs)) {
      this.stored.areYouOk = reduceAreYouOk(this.stored.areYouOk, { type: "timeout", at: nowMs });
      await this.onEscalated(false, locale);
    }

    const arriveBy = this.stored.trip.checkIn.arriveByEpochMs;
    if (
      arriveBy &&
      !this.overdueNotified &&
      nowMs > arriveBy + this.stored.trip.checkIn.graceMinutes * 60_000 &&
      this.stored.trip.status === "active"
    ) {
      this.overdueNotified = true;
      this.stored.trip.status = "check_in_overdue";
      await showOverdueNotification(this.stored.trip.destinationLabel);
    }

    await this.maybePromptPeriodicCheckIn(nowMs, locale);

    await this.flushPending();
    await this.persist();
    this.emit();
  }

  /**
   * Private check-in mode has no continuous location feed, so instead of
   * the deviation/stop/etc rules it relies on the traveller periodically
   * confirming they're fine. A missed periodic prompt behaves exactly
   * like any other detection event: it opens the same Are-you-OK prompt,
   * which escalates (and, per shouldRevealLiveLocation, finally reveals
   * where the traveller is) if it's never answered.
   */
  private async maybePromptPeriodicCheckIn(nowMs: number, locale: Locale) {
    if (!this.stored) return;
    const { checkIn } = this.stored.trip;
    if (checkIn.mode !== "private_check_in" || !checkIn.periodicPromptMinutes) return;
    if (this.stored.trip.status !== "active" || this.stored.areYouOk.state !== "idle") return;
    const since = this.stored.lastPeriodicPromptAt ?? this.stored.trip.startedAt ?? this.stored.trip.createdAt;
    if (nowMs - since < checkIn.periodicPromptMinutes * 60_000) return;

    this.stored.lastPeriodicPromptAt = nowMs;
    const event: DetectionEvent = {
      reason: "missed_check_in",
      at: nowMs,
      details: "Periodic private check-in",
      severity: "info",
    };
    await this.handleEvents([event], locale);
  }

  private async handleEvents(events: DetectionEvent[], locale: Locale) {
    if (!this.stored) return;
    for (const event of events) {
      this.stored.history.push(event);
      this.lastEvent = event;
      this.stored.areYouOk = reduceAreYouOk(this.stored.areYouOk, {
        type: "detectionTrigger",
        reason: event.reason,
        at: event.at,
      });
      if (this.stored.areYouOk.state === "prompting") {
        const reasonText = this.reasonText(event.reason, locale);
        await showAreYouOkPrompt(reasonText);
        if ((await getSettings()).voicePromptsEnabled) {
          speak(`${t(locale, "areYouOk.title")}. ${t(locale, "areYouOk.body", { reason: reasonText })}`, locale);
        }
      }
    }
  }

  imOk() {
    if (!this.stored) return;
    this.stored.areYouOk = reduceAreYouOk(this.stored.areYouOk, { type: "imOk", at: Date.now() });
    this.persist();
    this.emit();
  }

  extend(extraSeconds: number) {
    if (!this.stored) return;
    this.stored.areYouOk = reduceAreYouOk(this.stored.areYouOk, { type: "extend", at: Date.now(), extraSeconds });
    this.persist();
    this.emit();
  }

  async needHelp(locale: Locale = "en") {
    if (!this.stored) return;
    this.stored.areYouOk = reduceAreYouOk(this.stored.areYouOk, { type: "needHelp", at: Date.now() });
    await this.onEscalated(false, locale);
  }

  async manualSos() {
    if (!this.stored) return;
    this.stored.areYouOk = reduceAreYouOk(this.stored.areYouOk, { type: "manualSos", at: Date.now() });
    // Silent SOS stays silent by design — no voice prompt, no sound (see onEscalated's silent branch).
    await this.onEscalated(true);
  }

  private async onEscalated(silent: boolean, locale: Locale = "en") {
    if (!this.stored) return;
    this.stored.trip.status = "alert_contacts_notified";
    await showEscalatedNotification(silent);
    if (!silent && (await getSettings()).voicePromptsEnabled) {
      speak(`${t(locale, "sos.active")}. ${t(locale, "sos.callReminder")}`, locale);
    }
    await this.persist();
    this.emit();
  }

  private async markArrived() {
    if (!this.stored) return;
    this.stored.trip.status = "arrived_safely";
    this.stored.trip.endedAt = Date.now();
    await this.stopSharingInfra();
    await endRelayTrip(this.stored.shareToken, this.writeToken!).catch(() => {});
    await this.persist();
    this.emit();
  }

  /** Traveller-confirmed arrival — the fallback for when geocoding couldn't resolve a destination to check arrival automatically. */
  async confirmArrival(): Promise<void> {
    await this.markArrived();
  }

  /** Pulls accept/leave/ack state for each contact's link from the relay, so the traveller can see who's actually watching. */
  async refreshRecipients(): Promise<void> {
    if (!this.stored || !this.writeToken) return;
    try {
      const { recipients } = await listRelayRecipients(this.stored.shareToken, this.writeToken);
      const byToken = new Map(recipients.map((r) => [r.recipientToken, r]));
      this.stored.recipients = this.stored.recipients.map((r) => {
        const remote = byToken.get(r.recipientToken);
        if (!remote) return r;
        return {
          ...r,
          acceptedAt: remote.acceptedAt ?? undefined,
          leftAt: remote.leftAt ?? undefined,
          ackedAt: remote.ackedAt ?? undefined,
        };
      });
      await this.persist();
      this.emit();
    } catch {
      // Offline: keep showing the last known state.
    }
  }

  async endTrip(): Promise<void> {
    if (!this.stored) return;
    this.stored.trip.status = "ended_by_traveller";
    this.stored.trip.endedAt = Date.now();
    await this.stopSharingInfra();
    await endRelayTrip(this.stored.shareToken, this.writeToken!).catch(() => {});
    await this.persist();
    this.emit();
  }

  /** Stop sharing with everyone immediately — the one-tap panic-free kill switch. */
  async stopSharingWithEveryone(): Promise<void> {
    if (!this.stored || !this.writeToken) return;
    await revokeRelayTrip(this.stored.shareToken, this.writeToken).catch(() => {});
    this.stored.trip.status = "ended_by_traveller";
    this.stored.trip.endedAt = Date.now();
    await this.stopSharingInfra();
    await this.persist();
    this.emit();
  }

  async extendMaxDuration(extraMinutes: number): Promise<void> {
    if (!this.stored || !this.writeToken) return;
    await extendRelayTrip(this.stored.shareToken, this.writeToken, extraMinutes).catch(() => {});
    this.stored.trip.maxDurationMinutes += extraMinutes;
    await this.persist();
    this.emit();
  }

  private async stopSharingInfra() {
    await stopBackgroundTracking().catch(() => {});
    await hideSharingIndicator().catch(() => {});
  }

  async deleteTrip(): Promise<void> {
    if (!this.stored) return;
    const id = this.stored.trip.id;
    await this.stopSharingInfra();
    await deleteStoredTrip(id);
    await deleteTripSecrets(id);
    this.stored = null;
    this.monitor = null;
    this.tripKey = null;
    this.noncePrefix = null;
    this.writeToken = null;
    this.emit();
  }

  private buildPayload(point: GeoPoint): TripUpdatePayload | null {
    if (!this.stored) return null;
    const recentHistory = this.monitor?.getHistory().slice(-20) ?? [];
    const activeAlert =
      this.stored.areYouOk.state === "escalated" && this.lastEvent
        ? {
            reason: this.lastEvent.reason,
            message: this.lastEvent.details,
            at: this.lastEvent.at,
          }
        : undefined;
    return {
      v: 1,
      lat: point.lat,
      lon: point.lon,
      t: point.t,
      accuracyM: point.accuracyM,
      speedMps: point.speedMps,
      status: this.stored.trip.status,
      destinationLabel: this.stored.trip.destinationLabel,
      vehicle: this.stored.trip.vehicle,
      sharingExpiresAt: this.stored.trip.createdAt + this.stored.trip.maxDurationMinutes * 60_000,
      activeAlert,
      trail: recentHistory.map((p) => ({ lat: p.lat, lon: p.lon, t: p.t })),
    };
  }

  /**
   * In private check-in mode the promise to the traveller (and shown to
   * them in Trip Setup) is "contacts see nothing live — only an alert if
   * you miss a check-in or go overdue." So unlike live sharing, an
   * in-progress-and-fine private trip publishes nothing at all; the
   * viewer link simply shows no data until there's something to show,
   * which is itself the intended signal (Principle 6: distinguish "no
   * data" from "danger," never show a stale-but-reassuring position).
   */
  private shouldRevealLiveLocation(): boolean {
    if (!this.stored) return false;
    if (this.stored.trip.checkIn.mode !== "private_check_in") return true;
    return (
      this.stored.trip.status === "check_in_overdue" ||
      this.stored.trip.status === "alert_contacts_notified" ||
      this.stored.areYouOk.state === "escalated"
    );
  }

  private async publishUpdate(point: GeoPoint) {
    if (!this.stored || !this.tripKey || !this.noncePrefix || !this.writeToken) return;
    if (!this.shouldRevealLiveLocation()) return;
    const payload = this.buildPayload(point);
    if (!payload) return;
    const counter = this.stored.sendCounter++;
    const envelope = encryptLocationUpdate(this.tripKey, this.noncePrefix, counter, encodeTripUpdate(payload));
    this.stored.pendingUpdates.push(envelope);
    if (this.stored.pendingUpdates.length > 500) {
      this.stored.pendingUpdates.splice(0, this.stored.pendingUpdates.length - 500);
    }
  }

  private async flushPending() {
    if (!this.stored || !this.writeToken) return;
    while (this.stored.pendingUpdates.length > 0) {
      const next = this.stored.pendingUpdates[0];
      try {
        await postLocationUpdate(this.stored.shareToken, this.writeToken, next);
        this.stored.pendingUpdates.shift();
      } catch {
        // Offline or relay unreachable: leave the queue intact and retry on
        // the next tick/ingest. The traveller's own trail is preserved
        // locally regardless (see TripMonitor history) and syncs once a
        // connection returns.
        break;
      }
    }
  }
}

export const tripRuntime = new TripRuntime();
export type { TripStatus };
