import type { GeoPoint, RouteOption, VehicleType } from "../trip/types.js";
import { CHENNAI_PLACES, KNOWN_CHENNAI_DEAD_ZONES, type NamedPlace } from "./chennaiPlaces.js";
import { mulberry32, seedFromString } from "./prng.js";
import { haversineMeters, bearingDegrees, destinationPoint } from "../utils/geo.js";

export type ScenarioKind =
  | "normal"
  | "planned_detour_flyover"
  | "unplanned_detour_one_way"
  | "traffic_jam_slow"
  | "unexpected_stop"
  | "tunnel_signal_loss"
  | "subway_signal_loss"
  | "shared_auto_multi_stop"
  | "speed_anomaly"
  | "trip_overrun_no_arrival"
  | "clean_night_trip";

export interface SimulatedTrip {
  id: string;
  scenario: ScenarioKind;
  vehicleType: VehicleType;
  origin: NamedPlace;
  destination: NamedPlace;
  startedAt: number;
  /** The planned/primary route as originally computed (before any detour). */
  plannedRoute: RouteOption;
  /** What the on-device monitor should be given as "accepted route" for this run. */
  monitorAcceptedRoute: RouteOption;
  /** Points as actually "recorded" by the phone, i.e. after removing signal-loss gaps. */
  recordedPoints: GeoPoint[];
  /** Full ground-truth path including points dropped to simulate signal loss. */
  groundTruthPoints: GeoPoint[];
  arriveByEpochMs: number;
  /** What a correct detector is expected to do for this trip. */
  expected: {
    deviation: boolean;
    unexpectedStop: boolean;
    signalLoss: boolean;
    speedAnomaly: boolean;
    overrun: boolean;
    arrives: boolean;
  };
  isDeadZoneAware: boolean;
  /** When isDeadZoneAware, the point around which the simulated dead zone sits. */
  deadZoneCenter?: GeoPoint;
}

function pick<T>(arr: T[], rand: () => number): T {
  return arr[Math.floor(rand() * arr.length)];
}

function interpolate(a: NamedPlace, b: NamedPlace, frac: number): { lat: number; lon: number } {
  return { lat: a.lat + (b.lat - a.lat) * frac, lon: a.lon + (b.lon - a.lon) * frac };
}

/** Builds a road-like polyline between two places: straight-line interpolation
 *  with small lateral jitter so it isn't a perfectly straight synthetic line. */
function buildBasePath(
  origin: NamedPlace,
  destination: NamedPlace,
  startMs: number,
  avgSpeedKmh: number,
  rand: () => number,
  sampleSeconds = 10
): GeoPoint[] {
  const straightDistanceM = haversineMeters(
    { lat: origin.lat, lon: origin.lon, t: 0 },
    { lat: destination.lat, lon: destination.lon, t: 0 }
  );
  const roadFactor = 1.25; // roads are never perfectly straight
  const distanceM = straightDistanceM * roadFactor;
  const totalSeconds = Math.max(60, (distanceM / 1000 / avgSpeedKmh) * 3600);
  const steps = Math.max(2, Math.round(totalSeconds / sampleSeconds));

  const points: GeoPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    const base = interpolate(origin, destination, frac);
    // small perpendicular jitter, tapering to zero at both ends
    const taper = Math.sin(Math.PI * frac);
    const jitterLat = (rand() - 0.5) * 0.0015 * taper;
    const jitterLon = (rand() - 0.5) * 0.0015 * taper;
    points.push({
      lat: base.lat + jitterLat,
      lon: base.lon + jitterLon,
      t: startMs + i * sampleSeconds * 1000,
      accuracyM: 8 + rand() * 12,
      speedMps: (avgSpeedKmh * 1000) / 3600,
    });
  }
  return points;
}

function toRouteOption(points: GeoPoint[], id: string, source: RouteOption["source"]): RouteOption {
  let dist = 0;
  for (let i = 1; i < points.length; i++) dist += haversineMeters(points[i - 1], points[i]);
  const durationSeconds =
    points.length > 1 ? (points[points.length - 1].t - points[0].t) / 1000 : 0;
  return { id, points, distanceMeters: dist, durationSeconds, source };
}

let counter = 0;

export function generateSimulatedTrip(
  scenario: ScenarioKind,
  seedStr: string,
  startedAt = Date.now()
): SimulatedTrip {
  const rand = mulberry32(seedFromString(seedStr));
  const origin = pick(CHENNAI_PLACES, rand);
  let destination = pick(CHENNAI_PLACES, rand);
  while (destination.name === origin.name) destination = pick(CHENNAI_PLACES, rand);

  const vehicleType: VehicleType = pick(["cab", "auto", "shared_auto", "bus"], rand);
  const avgSpeedKmh = vehicleType === "bus" ? 20 : vehicleType === "cab" ? 28 : 22;

  const basePath = buildBasePath(origin, destination, startedAt, avgSpeedKmh, rand);
  const plannedRoute = toRouteOption(basePath, `${seedStr}-planned`, "primary");

  let groundTruthPoints = basePath.slice();
  let monitorAcceptedRoute = plannedRoute;
  let recordedPoints = basePath.slice();

  const expected = {
    deviation: false,
    unexpectedStop: false,
    signalLoss: false,
    speedAnomaly: false,
    overrun: false,
    arrives: true,
  };
  let isDeadZoneAware = false;
  let deadZoneCenter: GeoPoint | undefined;

  const midIdx = Math.floor(groundTruthPoints.length / 2);

  switch (scenario) {
    case "normal":
    case "clean_night_trip":
      break;

    case "planned_detour_flyover": {
      const detour = insertDetour(groundTruthPoints, midIdx, rand, 450);
      groundTruthPoints = detour;
      recordedPoints = detour;
      // Traveller accepted the driver's alternative route, so the monitor is
      // given a route that already includes the detour: no deviation expected.
      monitorAcceptedRoute = toRouteOption(detour, `${seedStr}-accepted`, "driver_suggested");
      expected.deviation = false;
      break;
    }

    case "unplanned_detour_one_way": {
      const detour = insertDetour(groundTruthPoints, midIdx, rand, 1000, 40);
      groundTruthPoints = detour;
      recordedPoints = detour;
      // Monitor still only knows about the original planned route.
      monitorAcceptedRoute = plannedRoute;
      expected.deviation = true;
      break;
    }

    case "traffic_jam_slow": {
      const jammed = insertCreep(groundTruthPoints, midIdx, rand, 10 * 60_000);
      groundTruthPoints = jammed;
      recordedPoints = jammed;
      expected.unexpectedStop = false; // crawling counts as movement, not a stop
      break;
    }

    case "unexpected_stop": {
      const stopped = insertFullStop(groundTruthPoints, midIdx, 10 * 60_000);
      groundTruthPoints = stopped;
      recordedPoints = stopped;
      expected.unexpectedStop = true;
      break;
    }

    case "tunnel_signal_loss": {
      const { full, recorded } = insertSignalGap(groundTruthPoints, midIdx, 70_000);
      groundTruthPoints = full;
      recordedPoints = recorded;
      isDeadZoneAware = true;
      deadZoneCenter = groundTruthPoints[midIdx];
      expected.signalLoss = false; // within dead-zone grace period, shouldn't fire
      break;
    }

    case "subway_signal_loss": {
      const { full, recorded } = insertSignalGap(groundTruthPoints, midIdx, 5 * 60_000);
      groundTruthPoints = full;
      recordedPoints = recorded;
      isDeadZoneAware = true;
      deadZoneCenter = groundTruthPoints[midIdx];
      expected.signalLoss = true; // long enough to exceed even dead-zone grace
      break;
    }

    case "shared_auto_multi_stop": {
      let withStops = groundTruthPoints;
      withStops = insertFullStop(withStops, Math.floor(withStops.length * 0.3), 90_000);
      withStops = insertFullStop(withStops, Math.floor(withStops.length * 0.6), 90_000);
      groundTruthPoints = withStops;
      recordedPoints = withStops;
      expected.unexpectedStop = false; // short pickup/drop stops, below threshold
      break;
    }

    case "speed_anomaly": {
      const sped = insertSpeedBurst(groundTruthPoints, midIdx, rand);
      groundTruthPoints = sped;
      recordedPoints = sped;
      expected.speedAnomaly = true;
      break;
    }

    case "trip_overrun_no_arrival": {
      // Truncate before arrival and never reach the destination.
      groundTruthPoints = groundTruthPoints.slice(0, Math.max(2, midIdx));
      recordedPoints = groundTruthPoints;
      expected.overrun = true;
      expected.arrives = false;
      // No fixes at all after this point is itself a real signal-loss condition.
      expected.signalLoss = true;
      break;
    }
  }

  const tripDurationMs =
    groundTruthPoints[groundTruthPoints.length - 1].t - groundTruthPoints[0].t;
  const arriveByEpochMs =
    scenario === "trip_overrun_no_arrival"
      ? startedAt + tripDurationMs * 0.4
      : startedAt + tripDurationMs + 2 * 60_000;

  counter++;
  return {
    id: `sim-${seedStr}-${counter}`,
    scenario,
    vehicleType,
    origin,
    destination,
    startedAt,
    plannedRoute,
    monitorAcceptedRoute,
    recordedPoints,
    groundTruthPoints,
    arriveByEpochMs,
    expected,
    isDeadZoneAware,
    deadZoneCenter,
  };
}

/**
 * Moves away from the route for a sustained plateau (not just a brief bump),
 * so "stayed off-route for N minutes" scenarios actually hold the offset
 * long enough to exceed a sustain-window threshold, then returns to the route.
 */
function insertDetour(
  points: GeoPoint[],
  atIdx: number,
  rand: () => number,
  detourMeters: number,
  holdSteps = 20
): GeoPoint[] {
  const result = points.slice();
  const anchor = result[atIdx];
  // Offset perpendicular to the route's own local direction, so the detour
  // is genuinely sideways off the road (not accidentally angling back
  // toward a later point further along the same route).
  const prevForBearing = result[Math.max(0, atIdx - 1)];
  const localBearing = bearingDegrees(prevForBearing, anchor);
  const perpBearing = localBearing + (rand() > 0.5 ? 90 : -90);
  const rampSteps = 3;
  const detourPoints: GeoPoint[] = [];
  const totalSteps = rampSteps * 2 + holdSteps;
  for (let i = 1; i <= totalSteps; i++) {
    let bump: number;
    if (i <= rampSteps) bump = i / rampSteps;
    else if (i <= rampSteps + holdSteps) bump = 1;
    else bump = Math.max(0, 1 - (i - rampSteps - holdSteps) / rampSteps);
    const offsetPoint = destinationPoint(anchor, perpBearing, detourMeters * bump);
    detourPoints.push({
      lat: offsetPoint.lat,
      lon: offsetPoint.lon,
      t: anchor.t + i * 10_000,
      accuracyM: 10,
      speedMps: anchor.speedMps,
    });
  }
  const after = result.slice(atIdx + 1).map((p, i) => ({
    ...p,
    t: detourPoints[detourPoints.length - 1].t + (i + 1) * 10_000,
  }));
  return [...result.slice(0, atIdx + 1), ...detourPoints, ...after];
}

/**
 * Models a traffic jam as realistic stop-and-go: short bursts of forward
 * creep separated by short pauses, each pause well under any sensitivity's
 * "unexpected stop" threshold, so a jam alone never looks like a stop.
 */
function insertCreep(
  points: GeoPoint[],
  atIdx: number,
  rand: () => number,
  durationMs: number
): GeoPoint[] {
  const result = points.slice();
  const anchor = result[atIdx];
  const creepPoints: GeoPoint[] = [];
  let tCursor = anchor.t;
  let lat = anchor.lat;
  let lon = anchor.lon;
  const cycleMs = 90_000; // ~45s paused, ~45s creeping forward, repeated
  const cycles = Math.max(1, Math.round(durationMs / cycleMs));

  for (let c = 0; c < cycles; c++) {
    // paused phase: tiny GPS jitter only, well under the stationary radius
    for (let i = 0; i < 3; i++) {
      tCursor += 15_000;
      creepPoints.push({
        lat: lat + (rand() - 0.5) * 0.00003,
        lon: lon + (rand() - 0.5) * 0.00003,
        t: tCursor,
        accuracyM: 10,
        speedMps: 0,
      });
    }
    // creep phase: a clear forward jump, well over the stationary radius
    const stepM = 90 + rand() * 40;
    lat += stepM / 111320;
    tCursor += 15_000;
    creepPoints.push({ lat, lon, t: tCursor, accuracyM: 10, speedMps: stepM / 15 });
  }

  const after = result.slice(atIdx + 1).map((p, i) => ({
    ...p,
    t: tCursor + (i + 1) * 10_000,
  }));
  return [...result.slice(0, atIdx + 1), ...creepPoints, ...after];
}

function insertFullStop(points: GeoPoint[], atIdx: number, durationMs: number): GeoPoint[] {
  const result = points.slice();
  const anchor = result[atIdx];
  const stopPoints: GeoPoint[] = [];
  const steps = Math.round(durationMs / 15_000);
  for (let i = 1; i <= steps; i++) {
    stopPoints.push({ lat: anchor.lat, lon: anchor.lon, t: anchor.t + i * 15_000, accuracyM: 8, speedMps: 0 });
  }
  const after = result.slice(atIdx + 1).map((p, i) => ({
    ...p,
    t: stopPoints[stopPoints.length - 1].t + (i + 1) * 10_000,
  }));
  return [...result.slice(0, atIdx + 1), ...stopPoints, ...after];
}

function insertSignalGap(
  points: GeoPoint[],
  atIdx: number,
  gapMs: number
): { full: GeoPoint[]; recorded: GeoPoint[] } {
  const full = points.slice();
  // In the "full" ground truth, keep a straight-line fill so distances make sense.
  const before = full[atIdx];
  const after = full[atIdx + 1] ?? before;
  const fillSteps = Math.round(gapMs / 10_000);
  const fill: GeoPoint[] = [];
  for (let i = 1; i <= fillSteps; i++) {
    const frac = i / (fillSteps + 1);
    fill.push({
      lat: before.lat + (after.lat - before.lat) * frac,
      lon: before.lon + (after.lon - before.lon) * frac,
      t: before.t + i * 10_000,
      accuracyM: 500, // would-be-poor fix, which is exactly why it's dropped
      speedMps: before.speedMps,
    });
  }
  const shiftedAfter = full.slice(atIdx + 1).map((p, i) => ({
    ...p,
    t: fill[fill.length - 1].t + (i + 1) * 10_000,
  }));
  const fullWithGapFilled = [...full.slice(0, atIdx + 1), ...fill, ...shiftedAfter];

  // Recorded points: identical, minus the dropped-fix window (that's the signal loss).
  const recorded = [...full.slice(0, atIdx + 1), ...shiftedAfter];
  return { full: fullWithGapFilled, recorded };
}

function insertSpeedBurst(points: GeoPoint[], atIdx: number, rand: () => number): GeoPoint[] {
  const result = points.slice();
  for (let i = atIdx; i < Math.min(atIdx + 5, result.length); i++) {
    result[i] = { ...result[i], speedMps: 45 + rand() * 10 }; // ~160-200 km/h, implausible
  }
  return result;
}

export const DEAD_ZONES_FOR_SIM = KNOWN_CHENNAI_DEAD_ZONES;
