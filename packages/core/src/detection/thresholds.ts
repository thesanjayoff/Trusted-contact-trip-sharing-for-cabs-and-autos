import type { Sensitivity } from "../config/appConfig.js";

export interface DetectionThresholds {
  /** Meters off the accepted/expected route before flagging deviation. */
  routeDeviationMeters: number;
  /** How long (minutes) a deviation must persist before alerting, to absorb GPS jitter / brief detours. */
  routeDeviationSustainMinutes: number;
  /** Minutes stationary (speed ~0, same place) before an unexpected stop fires. */
  unexpectedStopMinutes: number;
  /** Meters of movement that still counts as "stationary" for the stop detector. */
  stationaryRadiusMeters: number;
  /** Seconds with no fix before "signal loss" fires on an ordinary road. */
  signalLossSeconds: number;
  /** Seconds with no fix before firing inside a known dead zone (tunnel/subway/flyover). */
  signalLossDeadZoneSeconds: number;
  /** km/h above which sustained speed is implausible for the vehicle and flagged. */
  maxPlausibleSpeedKmh: number;
  /** Consecutive anomalous-speed points required before firing (debounce GPS spikes). */
  speedAnomalySustainPoints: number;
  /** Minutes moving consistently away from the destination before flagging direction. */
  directionAwaySustainMinutes: number;
  /** Extra grace (minutes) added on top of arrive-by time before "overrun". */
  overrunGraceMinutes: number;
}

const BALANCED: DetectionThresholds = {
  routeDeviationMeters: 400,
  routeDeviationSustainMinutes: 3,
  unexpectedStopMinutes: 7,
  stationaryRadiusMeters: 60,
  signalLossSeconds: 90,
  signalLossDeadZoneSeconds: 240,
  maxPlausibleSpeedKmh: 110,
  speedAnomalySustainPoints: 3,
  directionAwaySustainMinutes: 4,
  overrunGraceMinutes: 15,
};

const RELAXED: DetectionThresholds = {
  ...BALANCED,
  routeDeviationMeters: 700,
  routeDeviationSustainMinutes: 5,
  unexpectedStopMinutes: 12,
  signalLossSeconds: 150,
  signalLossDeadZoneSeconds: 300,
  directionAwaySustainMinutes: 6,
  overrunGraceMinutes: 25,
};

const CAREFUL: DetectionThresholds = {
  ...BALANCED,
  routeDeviationMeters: 250,
  routeDeviationSustainMinutes: 2,
  unexpectedStopMinutes: 4,
  signalLossSeconds: 60,
  signalLossDeadZoneSeconds: 180,
  directionAwaySustainMinutes: 2.5,
  overrunGraceMinutes: 8,
};

export const THRESHOLDS_BY_SENSITIVITY: Record<Sensitivity, DetectionThresholds> = {
  relaxed: RELAXED,
  balanced: BALANCED,
  careful: CAREFUL,
};

/** Late-night preset tightens whichever sensitivity is chosen a bit further. */
export function applyLateNightPreset(t: DetectionThresholds): DetectionThresholds {
  return {
    ...t,
    routeDeviationMeters: Math.round(t.routeDeviationMeters * 0.75),
    unexpectedStopMinutes: Math.max(2, t.unexpectedStopMinutes - 2),
    overrunGraceMinutes: Math.max(5, t.overrunGraceMinutes - 5),
  };
}
