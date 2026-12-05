import type { GeoPoint, RouteOption, DetectionEvent, AlertReason } from "../trip/types.js";
import {
  distanceToPolylineMeters,
  haversineMeters,
  bearingDegrees,
} from "../utils/geo.js";
import type { DetectionThresholds } from "./thresholds.js";

export interface KnownDeadZone {
  center: GeoPoint;
  radiusMeters: number;
  kind: "tunnel" | "subway" | "flyover" | "other";
}

export interface TripMonitorConfig {
  thresholds: DetectionThresholds;
  acceptedRoute?: RouteOption;
  destination?: GeoPoint;
  deadZones?: KnownDeadZone[];
  arriveByEpochMs?: number;
  /** Called by the engine; the caller decides what "now" fires each tick (real clock or simulated). */
}

interface InternalState {
  history: GeoPoint[];
  lastFixAt: number;
  deviationSinceMs: number | null;
  stationarySinceMs: number | null;
  stationaryAnchor: GeoPoint | null;
  directionAwaySinceMs: number | null;
  anomalousSpeedStreak: number;
  signalLossFiredForGapStartedAt: number | null;
  overrunFired: boolean;
  firedOnce: Set<string>;
}

/**
 * Incremental, on-device trip analysis. Feed it GPS fixes with `ingestPoint`;
 * call `tick(nowMs)` periodically (e.g. every 15-30s) even when no new fix
 * has arrived, so time-based rules (signal loss, trip overrun) still fire.
 *
 * Every rule is intentionally conservative and debounced: a single noisy
 * GPS point should never trigger an alert. Events are emitted once per
 * "episode" (e.g. one deviation event per continuous deviation), not once
 * per point, so the "Are you OK?" flow in the mobile app decides escalation.
 */
export class TripMonitor {
  private config: TripMonitorConfig;
  private state: InternalState = {
    history: [],
    lastFixAt: 0,
    deviationSinceMs: null,
    stationarySinceMs: null,
    stationaryAnchor: null,
    directionAwaySinceMs: null,
    anomalousSpeedStreak: 0,
    signalLossFiredForGapStartedAt: null,
    overrunFired: false,
    firedOnce: new Set(),
  };

  constructor(config: TripMonitorConfig) {
    this.config = config;
  }

  updateAcceptedRoute(route: RouteOption) {
    this.config.acceptedRoute = route;
    this.state.deviationSinceMs = null;
  }

  private emit(
    events: DetectionEvent[],
    reason: AlertReason,
    details: string,
    severity: DetectionEvent["severity"],
    point: GeoPoint | undefined,
    now: number
  ) {
    events.push({ reason, details, severity, point, at: now });
  }

  /** Feed a new GPS fix. Returns any events this fix caused. */
  ingestPoint(point: GeoPoint): DetectionEvent[] {
    const events: DetectionEvent[] = [];
    const { thresholds } = this.config;
    const prev = this.state.history[this.state.history.length - 1];

    this.state.history.push(point);
    if (this.state.history.length > 2000) this.state.history.shift();
    this.state.lastFixAt = point.t;
    if (this.state.signalLossFiredForGapStartedAt !== null) {
      this.state.signalLossFiredForGapStartedAt = null;
    }

    // --- route deviation ---
    if (this.config.acceptedRoute && this.config.acceptedRoute.points.length > 1) {
      const dist = distanceToPolylineMeters(point, this.config.acceptedRoute.points);
      if (dist > thresholds.routeDeviationMeters) {
        if (this.state.deviationSinceMs === null) {
          this.state.deviationSinceMs = point.t;
        }
        const sustainedMs = point.t - this.state.deviationSinceMs;
        if (
          sustainedMs >= thresholds.routeDeviationSustainMinutes * 60_000 &&
          !this.state.firedOnce.has("deviation_active")
        ) {
          this.state.firedOnce.add("deviation_active");
          this.emit(
            events,
            "route_deviation",
            `${Math.round(dist)}m off the expected route for ${Math.round(sustainedMs / 60000)} min`,
            "warning",
            point,
            point.t
          );
        }
      } else {
        this.state.deviationSinceMs = null;
        this.state.firedOnce.delete("deviation_active");
      }
    }

    // --- unexpected stop ---
    // Measured against a fixed anchor point (not the immediately previous
    // fix), so a vehicle creeping forward in small per-sample steps is never
    // mistaken for a stop just because any two consecutive fixes are close.
    if (prev) {
      if (this.state.stationaryAnchor === null) {
        this.state.stationaryAnchor = prev;
        this.state.stationarySinceMs = prev.t;
      }
      const movedFromAnchorM = haversineMeters(this.state.stationaryAnchor, point);
      if (movedFromAnchorM <= thresholds.stationaryRadiusMeters) {
        const stoppedMs = point.t - this.state.stationarySinceMs!;
        const atDestination =
          this.config.destination &&
          haversineMeters(point, this.config.destination) < thresholds.stationaryRadiusMeters;
        if (
          stoppedMs >= thresholds.unexpectedStopMinutes * 60_000 &&
          !atDestination &&
          !this.state.firedOnce.has("stop_active")
        ) {
          this.state.firedOnce.add("stop_active");
          this.emit(
            events,
            "unexpected_stop",
            `Stopped for ${Math.round(stoppedMs / 60000)} min away from the destination`,
            "warning",
            point,
            point.t
          );
        }
      } else {
        this.state.stationaryAnchor = point;
        this.state.stationarySinceMs = point.t;
        this.state.firedOnce.delete("stop_active");
      }

      // --- speed anomaly ---
      const dtS = (point.t - prev.t) / 1000;
      if (dtS > 0) {
        const speedKmh =
          (point.speedMps ?? haversineMeters(prev, point) / dtS) * 3.6;
        if (speedKmh > thresholds.maxPlausibleSpeedKmh) {
          this.state.anomalousSpeedStreak++;
        } else {
          this.state.anomalousSpeedStreak = 0;
        }
        if (
          this.state.anomalousSpeedStreak >= thresholds.speedAnomalySustainPoints &&
          !this.state.firedOnce.has("speed_active")
        ) {
          this.state.firedOnce.add("speed_active");
          this.emit(
            events,
            "speed_anomaly",
            `Sustained speed of ~${Math.round(speedKmh)} km/h is unusual for this trip`,
            "warning",
            point,
            point.t
          );
        }
      }
    }

    // --- direction away from destination ---
    if (this.config.destination && prev) {
      const distNow = haversineMeters(point, this.config.destination);
      const distPrev = haversineMeters(prev, this.config.destination);
      const movingAway = distNow > distPrev + 10; // small tolerance for jitter
      if (movingAway) {
        if (this.state.directionAwaySinceMs === null) {
          this.state.directionAwaySinceMs = prev.t;
        }
        const sustainedMs = point.t - this.state.directionAwaySinceMs;
        if (
          sustainedMs >= thresholds.directionAwaySustainMinutes * 60_000 &&
          !this.state.firedOnce.has("direction_active")
        ) {
          this.state.firedOnce.add("direction_active");
          this.emit(
            events,
            "direction_away",
            `Moving away from the destination for ${Math.round(sustainedMs / 60000)} min`,
            "warning",
            point,
            point.t
          );
        }
      } else {
        this.state.directionAwaySinceMs = null;
        this.state.firedOnce.delete("direction_active");
      }
    }

    return events;
  }

  /** Call periodically (e.g. every 15-30s) even without a new fix, for time-based rules. */
  tick(nowMs: number): DetectionEvent[] {
    const events: DetectionEvent[] = [];
    const { thresholds } = this.config;

    // --- signal loss ---
    if (this.state.lastFixAt > 0) {
      const gapMs = nowMs - this.state.lastFixAt;
      const last = this.state.history[this.state.history.length - 1];
      const inDeadZone =
        last && this.config.deadZones?.some(
          (z) => haversineMeters(last, z.center) < z.radiusMeters
        );
      const thresholdMs =
        (inDeadZone ? thresholds.signalLossDeadZoneSeconds : thresholds.signalLossSeconds) *
        1000;
      if (gapMs >= thresholdMs && this.state.signalLossFiredForGapStartedAt === null) {
        this.state.signalLossFiredForGapStartedAt = this.state.lastFixAt;
        this.emit(
          events,
          "signal_loss",
          `No GPS fix for ${Math.round(gapMs / 1000)}s${inDeadZone ? " (known dead zone)" : ""}; last seen at ${new Date(
            this.state.lastFixAt
          ).toISOString()}`,
          "warning",
          last,
          nowMs
        );
      }
    }

    // --- trip overrun ---
    if (this.config.arriveByEpochMs && !this.state.overrunFired) {
      const deadline = this.config.arriveByEpochMs + thresholds.overrunGraceMinutes * 60_000;
      if (nowMs > deadline) {
        this.state.overrunFired = true;
        this.emit(
          events,
          "trip_overrun",
          `Past arrive-by time plus ${thresholds.overrunGraceMinutes} min grace with no arrival`,
          "critical",
          this.state.history[this.state.history.length - 1],
          nowMs
        );
      }
    }

    return events;
  }

  getHistory(): GeoPoint[] {
    return this.state.history.slice();
  }

  /**
   * True once the traveller has been within arrival radius of the
   * destination for a sustained window (avoids flagging "arrived" just
   * because the route passes near the destination on the way elsewhere).
   */
  checkArrival(nowMs: number, sustainSeconds = 45, radiusMeters = 80): boolean {
    if (!this.config.destination) return false;
    const recent = this.state.history.filter((p) => nowMs - p.t <= sustainSeconds * 2000);
    if (recent.length === 0) return false;
    const allNear = recent.every(
      (p) => haversineMeters(p, this.config.destination!) <= radiusMeters
    );
    if (!allNear) return false;
    const earliestNear = recent[0].t;
    return nowMs - earliestNear >= sustainSeconds * 1000;
  }
}
