import type { Sensitivity } from "../config/appConfig.js";
import { THRESHOLDS_BY_SENSITIVITY } from "../detection/thresholds.js";
import { TripMonitor, type KnownDeadZone } from "../detection/tripMonitor.js";
import type { AlertReason } from "../trip/types.js";
import { generateSimulatedTrip, type ScenarioKind } from "./tripGenerator.js";

export const ALL_SCENARIOS: ScenarioKind[] = [
  "normal",
  "planned_detour_flyover",
  "unplanned_detour_one_way",
  "traffic_jam_slow",
  "unexpected_stop",
  "tunnel_signal_loss",
  "subway_signal_loss",
  "shared_auto_multi_stop",
  "speed_anomaly",
  "trip_overrun_no_arrival",
  "clean_night_trip",
];

interface RunResult {
  scenario: ScenarioKind;
  sensitivity: Sensitivity;
  firedReasons: Set<AlertReason>;
  expected: ReturnType<typeof generateSimulatedTrip>["expected"];
  firstAlertAtMs: number | null;
  injectedAtMs: number | null;
}

function reasonExpectedForScenario(
  expected: RunResult["expected"]
): Partial<Record<AlertReason, boolean>> {
  return {
    route_deviation: expected.deviation,
    unexpected_stop: expected.unexpectedStop,
    signal_loss: expected.signalLoss,
    speed_anomaly: expected.speedAnomaly,
    trip_overrun: expected.overrun,
  };
}

function runOneTrip(scenario: ScenarioKind, sensitivity: Sensitivity, seed: string): RunResult {
  const trip = generateSimulatedTrip(scenario, seed);
  const thresholds = THRESHOLDS_BY_SENSITIVITY[sensitivity];
  const deadZones: KnownDeadZone[] = trip.deadZoneCenter
    ? [{ center: trip.deadZoneCenter, radiusMeters: 500, kind: "tunnel" }]
    : [];

  const monitor = new TripMonitor({
    thresholds,
    acceptedRoute: trip.monitorAcceptedRoute,
    destination: {
      lat: trip.destination.lat,
      lon: trip.destination.lon,
      t: trip.recordedPoints[trip.recordedPoints.length - 1].t,
    },
    deadZones,
    arriveByEpochMs: trip.arriveByEpochMs,
  });

  const firedReasons = new Set<AlertReason>();
  let firstAlertAtMs: number | null = null;
  const collect = (events: { reason: AlertReason; at: number }[]) => {
    for (const e of events) {
      firedReasons.add(e.reason);
      if (firstAlertAtMs === null) firstAlertAtMs = e.at;
    }
  };

  const injectedAtMs =
    scenario === "normal" || scenario === "clean_night_trip"
      ? null
      : trip.recordedPoints[Math.floor(trip.recordedPoints.length / 2)].t;

  // Simulate the mobile app's periodic tick (every 15s of wall-clock time),
  // interleaved with real fixes, so gap-based rules (signal loss, overrun)
  // see the actual elapsed time rather than only the instant each fix arrives.
  const TICK_STEP_MS = 15_000;
  let prevT = trip.recordedPoints[0].t;
  for (const p of trip.recordedPoints) {
    for (let tTick = prevT + TICK_STEP_MS; tTick < p.t; tTick += TICK_STEP_MS) {
      collect(monitor.tick(tTick));
    }
    collect(monitor.ingestPoint(p));
    collect(monitor.tick(p.t));
    prevT = p.t;
  }

  if (trip.expected.arrives) {
    // Monitoring stops once the traveller arrives; one last tick flushes state.
    collect(monitor.tick(prevT + TICK_STEP_MS));
  } else {
    // No arrival: keep ticking until past the overdue deadline, as the app would,
    // and always at least long enough to clear the signal-loss threshold too, so
    // a short overrun grace (careful sensitivity) doesn't starve that check.
    const horizon = Math.max(
      trip.arriveByEpochMs + thresholds.overrunGraceMinutes * 60_000 + 2 * 60_000,
      prevT + thresholds.signalLossDeadZoneSeconds * 1000 + 60_000
    );
    for (let tTick = prevT + TICK_STEP_MS; tTick <= horizon; tTick += TICK_STEP_MS) {
      collect(monitor.tick(tTick));
    }
  }

  return { scenario, sensitivity, firedReasons, expected: trip.expected, firstAlertAtMs, injectedAtMs };
}

export interface RuleStats {
  reason: AlertReason;
  truePositive: number;
  falsePositive: number;
  trueNegative: number;
  falseNegative: number;
}

export interface EvaluationReport {
  sensitivity: Sensitivity;
  tripsPerScenario: number;
  ruleStats: RuleStats[];
  falseAlarmsPer100Trips: number;
  medianTimeToFirstAlertMs: number | null;
}

export function runEvaluation(
  sensitivity: Sensitivity,
  tripsPerScenario = 10
): EvaluationReport {
  const reasons: AlertReason[] = [
    "route_deviation",
    "unexpected_stop",
    "signal_loss",
    "speed_anomaly",
    "trip_overrun",
  ];
  const statsByReason = new Map<AlertReason, RuleStats>(
    reasons.map((r) => [r, { reason: r, truePositive: 0, falsePositive: 0, trueNegative: 0, falseNegative: 0 }])
  );

  let falseAlarmTrips = 0;
  let totalTrips = 0;
  const timesToAlert: number[] = [];

  for (const scenario of ALL_SCENARIOS) {
    for (let i = 0; i < tripsPerScenario; i++) {
      const seed = `${scenario}-${sensitivity}-${i}`;
      const result = runOneTrip(scenario, sensitivity, seed);
      totalTrips++;
      const expectedMap = reasonExpectedForScenario(result.expected);

      let anyUnexpectedFire = false;
      for (const reason of reasons) {
        const expectedFire = expectedMap[reason] ?? false;
        const actualFire = result.firedReasons.has(reason);
        const stat = statsByReason.get(reason)!;
        if (expectedFire && actualFire) stat.truePositive++;
        else if (!expectedFire && actualFire) {
          stat.falsePositive++;
          anyUnexpectedFire = true;
        } else if (expectedFire && !actualFire) stat.falseNegative++;
        else stat.trueNegative++;
      }
      if (anyUnexpectedFire) falseAlarmTrips++;

      if (result.injectedAtMs !== null && result.firstAlertAtMs !== null) {
        const wasExpected = Object.values(expectedMap).some(Boolean);
        if (wasExpected) {
          timesToAlert.push(Math.max(0, result.firstAlertAtMs - result.injectedAtMs));
        }
      }
    }
  }

  timesToAlert.sort((a, b) => a - b);
  const median =
    timesToAlert.length === 0 ? null : timesToAlert[Math.floor(timesToAlert.length / 2)];

  return {
    sensitivity,
    tripsPerScenario,
    ruleStats: Array.from(statsByReason.values()),
    falseAlarmsPer100Trips: (falseAlarmTrips / totalTrips) * 100,
    medianTimeToFirstAlertMs: median,
  };
}

export function precisionRecall(stat: RuleStats): { precision: number | null; recall: number | null } {
  const precision =
    stat.truePositive + stat.falsePositive === 0
      ? null
      : stat.truePositive / (stat.truePositive + stat.falsePositive);
  const recall =
    stat.truePositive + stat.falseNegative === 0
      ? null
      : stat.truePositive / (stat.truePositive + stat.falseNegative);
  return { precision, recall };
}

export function formatReport(report: EvaluationReport): string {
  const lines: string[] = [];
  lines.push(`Sensitivity: ${report.sensitivity} (${report.tripsPerScenario} trips/scenario, ${ALL_SCENARIOS.length} scenarios)`);
  lines.push(`False alarm rate: ${report.falseAlarmsPer100Trips.toFixed(1)} per 100 trips`);
  lines.push(
    `Median time to first alert after an injected event: ${
      report.medianTimeToFirstAlertMs === null ? "n/a" : `${Math.round(report.medianTimeToFirstAlertMs / 1000)}s`
    }`
  );
  for (const stat of report.ruleStats) {
    const { precision, recall } = precisionRecall(stat);
    lines.push(
      `  ${stat.reason}: TP=${stat.truePositive} FP=${stat.falsePositive} FN=${stat.falseNegative} TN=${stat.trueNegative} ` +
        `precision=${precision === null ? "n/a" : precision.toFixed(2)} recall=${recall === null ? "n/a" : recall.toFixed(2)}`
    );
  }
  return lines.join("\n");
}
