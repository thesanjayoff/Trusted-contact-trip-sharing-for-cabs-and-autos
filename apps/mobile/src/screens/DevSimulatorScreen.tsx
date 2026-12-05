import React, { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import {
  ALL_SCENARIOS,
  generateSimulatedTrip,
  type ScenarioKind,
  type GeoPoint,
} from "@payana/core";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";
import { Screen, Heading, Subtext, Card, Button, colors } from "../components/ui.js";
import { useContactsStore } from "../state/contactsStore.js";
import { useTripRuntime } from "../state/useTripRuntime.js";
import { tripRuntime } from "../runtime/tripRuntime.js";

type Props = NativeStackScreenProps<RootStackParamList, "DevSimulator">;

type Step = { kind: "tick"; t: number } | { kind: "point"; point: GeoPoint };

const TICK_STEP_MS = 15_000;
const STEP_INTERVAL_MS = 180;

function buildSteps(points: GeoPoint[], arriveByEpochMs: number): Step[] {
  const steps: Step[] = [];
  let lastT = points[0]?.t ?? Date.now();
  for (const point of points) {
    while (point.t - lastT > TICK_STEP_MS) {
      lastT += TICK_STEP_MS;
      steps.push({ kind: "tick", t: lastT });
    }
    steps.push({ kind: "point", point });
    lastT = point.t;
  }
  // Keep ticking a few minutes past the last fix / arrive-by time so
  // overrun and lingering signal-loss windows have a chance to resolve,
  // mirroring the evaluation harness in @payana/core/simulator/evaluate.
  const horizon = Math.max(lastT + 5 * 60_000, arriveByEpochMs + 5 * 60_000);
  while (lastT < horizon) {
    lastT += TICK_STEP_MS;
    steps.push({ kind: "tick", t: lastT });
  }
  return steps;
}

export function DevSimulatorScreen({ navigation }: Props) {
  const { contacts, load, loaded, addContact } = useContactsStore();
  const { trip, history } = useTripRuntime();
  const [scenario, setScenario] = useState<ScenarioKind>("unplanned_detour_one_way");
  const [running, setRunning] = useState(false);
  const stepsRef = useRef<Step[]>([]);
  const indexRef = useRef(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  useEffect(() => () => {
    if (intervalRef.current) clearInterval(intervalRef.current);
  }, []);

  async function run() {
    let contactIds = contacts.map((c) => c.id);
    if (contactIds.length === 0) {
      await addContact("Test contact", "+910000000000");
      contactIds = [useContactsStore.getState().contacts[0].id];
    }

    const sim = generateSimulatedTrip(scenario, `dev-${Date.now()}`);
    await tripRuntime.startTrip({
      origin: sim.recordedPoints[0] ?? { lat: sim.origin.lat, lon: sim.origin.lon, t: sim.startedAt },
      destinationLabel: sim.destination.name,
      destination: { lat: sim.destination.lat, lon: sim.destination.lon, t: sim.startedAt },
      vehicle: { vehicleType: sim.vehicleType },
      routeOptions: [sim.monitorAcceptedRoute],
      selectedRouteId: sim.monitorAcceptedRoute.id,
      checkIn: { mode: "live_sharing", arriveByEpochMs: sim.arriveByEpochMs, graceMinutes: 15 },
      sensitivity: "balanced",
      maxDurationMinutes: 360,
      contactIds,
      simulated: true,
    });

    stepsRef.current = buildSteps(sim.recordedPoints, sim.arriveByEpochMs);
    indexRef.current = 0;
    setRunning(true);

    intervalRef.current = setInterval(() => {
      const steps = stepsRef.current;
      const i = indexRef.current;
      if (i >= steps.length) {
        if (intervalRef.current) clearInterval(intervalRef.current);
        setRunning(false);
        return;
      }
      const step = steps[i];
      if (step.kind === "point") {
        void tripRuntime.ingestPoint(step.point);
      } else {
        void tripRuntime.tick(step.t);
      }
      indexRef.current = i + 1;
    }, STEP_INTERVAL_MS);
  }

  function stop() {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setRunning(false);
    void tripRuntime.stopSharingWithEveryone();
  }

  return (
    <Screen>
      <Heading>Dev simulator</Heading>
      <Subtext>
        Plays a synthetic Chennai-style trip through the real on-device detector — the same code path as a live GPS
        trip — so you can see each rule fire without leaving your desk. Not a substitute for on-road or on-device
        testing.
      </Subtext>

      <Card>
        <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>Scenario</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {ALL_SCENARIOS.map((s) => (
            <Pressable
              key={s}
              onPress={() => setScenario(s)}
              style={{
                paddingVertical: 6,
                paddingHorizontal: 10,
                borderRadius: 999,
                backgroundColor: scenario === s ? colors.accent : colors.surfaceAlt,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 6,
              }}
            >
              <Text style={{ color: scenario === s ? "#04121f" : colors.textMuted, fontSize: 12, fontWeight: "600" }}>
                {s}
              </Text>
            </Pressable>
          ))}
        </View>
      </Card>

      {!running ? (
        <Button label="Run scenario" onPress={run} />
      ) : (
        <Button label="Stop" variant="danger" onPress={stop} />
      )}

      {trip && (
        <Card>
          <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 6 }}>Status: {trip.status}</Text>
          <ScrollView style={{ maxHeight: 220 }}>
            {history
              .slice()
              .reverse()
              .map((e, idx) => (
                <Text key={idx} style={{ color: colors.textMuted, fontSize: 12, marginBottom: 4 }}>
                  [{e.severity}] {e.reason}: {e.details}
                </Text>
              ))}
          </ScrollView>
        </Card>
      )}

      <Button label="Open active trip screen" variant="secondary" onPress={() => navigation.navigate("ActiveTrip")} />
    </Screen>
  );
}
