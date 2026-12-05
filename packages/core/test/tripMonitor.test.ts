import { describe, it, expect } from "vitest";
import { TripMonitor } from "../src/detection/tripMonitor.js";
import { THRESHOLDS_BY_SENSITIVITY } from "../src/detection/thresholds.js";
import type { GeoPoint, RouteOption } from "../src/trip/types.js";

const T0 = 1_700_000_000_000;

function straightRoute(startLat: number, startLon: number, n: number, stepM = 50): RouteOption {
  const points: GeoPoint[] = [];
  for (let i = 0; i < n; i++) {
    points.push({ lat: startLat + i * (stepM / 111320), lon: startLon, t: T0 + i * 10_000 });
  }
  return { id: "r1", points, distanceMeters: n * stepM, durationSeconds: n * 10, source: "primary" };
}

describe("TripMonitor route deviation", () => {
  it("does not fire while following the accepted route", () => {
    const route = straightRoute(13.0, 80.2, 40);
    const monitor = new TripMonitor({ thresholds: THRESHOLDS_BY_SENSITIVITY.balanced, acceptedRoute: route });
    let fired = false;
    for (const p of route.points) {
      const events = monitor.ingestPoint(p);
      if (events.some((e) => e.reason === "route_deviation")) fired = true;
    }
    expect(fired).toBe(false);
  });

  it("fires once a sustained deviation exceeds the distance and time threshold", () => {
    const route = straightRoute(13.0, 80.2, 40);
    const monitor = new TripMonitor({ thresholds: THRESHOLDS_BY_SENSITIVITY.balanced, acceptedRoute: route });
    const offRoute: GeoPoint[] = [];
    for (let i = 0; i < 25; i++) {
      offRoute.push({ lat: 13.0 + i * (50 / 111320), lon: 80.21, t: T0 + i * 10_000 }); // ~1.1km east, well beyond 400m
    }
    let fired = false;
    for (const p of offRoute) {
      const events = monitor.ingestPoint(p);
      if (events.some((e) => e.reason === "route_deviation")) fired = true;
    }
    expect(fired).toBe(true);
  });

  it("does not fire for a brief jog off-route shorter than the sustain window", () => {
    const route = straightRoute(13.0, 80.2, 40);
    const monitor = new TripMonitor({ thresholds: THRESHOLDS_BY_SENSITIVITY.balanced, acceptedRoute: route });
    const brief: GeoPoint[] = [
      { lat: 13.0, lon: 80.21, t: T0 },
      { lat: 13.0001, lon: 80.21, t: T0 + 10_000 },
    ]; // only 20s off-route
    let fired = false;
    for (const p of brief) {
      const events = monitor.ingestPoint(p);
      if (events.some((e) => e.reason === "route_deviation")) fired = true;
    }
    expect(fired).toBe(false);
  });
});

describe("TripMonitor unexpected stop", () => {
  it("fires after being stationary away from the destination past the threshold", () => {
    const monitor = new TripMonitor({
      thresholds: THRESHOLDS_BY_SENSITIVITY.balanced,
      destination: { lat: 13.2, lon: 80.4, t: 0 },
    });
    const stopped: GeoPoint[] = [];
    for (let i = 0; i < 50; i++) {
      stopped.push({ lat: 13.0, lon: 80.2, t: T0 + i * 15_000 }); // 50*15s ≈ 12.5 min stationary
    }
    let fired = false;
    for (const p of stopped) {
      const events = monitor.ingestPoint(p);
      if (events.some((e) => e.reason === "unexpected_stop")) fired = true;
    }
    expect(fired).toBe(true);
  });

  it("does not fire for a stop at the destination (arrival)", () => {
    const dest = { lat: 13.0, lon: 80.2, t: 0 };
    const monitor = new TripMonitor({ thresholds: THRESHOLDS_BY_SENSITIVITY.balanced, destination: dest });
    const stopped: GeoPoint[] = [];
    for (let i = 0; i < 50; i++) {
      stopped.push({ lat: 13.0, lon: 80.2, t: T0 + i * 15_000 });
    }
    let fired = false;
    for (const p of stopped) {
      const events = monitor.ingestPoint(p);
      if (events.some((e) => e.reason === "unexpected_stop")) fired = true;
    }
    expect(fired).toBe(false);
  });

  it("does not fire while crawling in traffic (small continuous movement)", () => {
    const monitor = new TripMonitor({
      thresholds: THRESHOLDS_BY_SENSITIVITY.balanced,
      destination: { lat: 13.2, lon: 80.4, t: 0 },
    });
    let fired = false;
    for (let i = 0; i < 60; i++) {
      // Each step moves ~70m, above the 60m "stationary radius", so never counts as a stop.
      const p = { lat: 13.0 + i * (70 / 111320), lon: 80.2, t: T0 + i * 10_000 };
      const events = monitor.ingestPoint(p);
      if (events.some((e) => e.reason === "unexpected_stop")) fired = true;
    }
    expect(fired).toBe(false);
  });
});

describe("TripMonitor signal loss and overrun", () => {
  it("fires signal_loss after the configured gap on an ordinary road", () => {
    const monitor = new TripMonitor({ thresholds: THRESHOLDS_BY_SENSITIVITY.balanced });
    monitor.ingestPoint({ lat: 13.0, lon: 80.2, t: T0 });
    const events = monitor.tick(T0 + 100_000); // 100s > 90s balanced threshold
    expect(events.some((e) => e.reason === "signal_loss")).toBe(true);
  });

  it("gives extra grace inside a known dead zone", () => {
    const monitor = new TripMonitor({
      thresholds: THRESHOLDS_BY_SENSITIVITY.balanced,
      deadZones: [{ center: { lat: 13.0, lon: 80.2, t: 0 }, radiusMeters: 300, kind: "tunnel" }],
    });
    monitor.ingestPoint({ lat: 13.0, lon: 80.2, t: T0 });
    const earlyEvents = monitor.tick(T0 + 100_000); // past ordinary threshold, within dead-zone grace
    expect(earlyEvents.some((e) => e.reason === "signal_loss")).toBe(false);
    const lateEvents = monitor.tick(T0 + 250_000); // past dead-zone grace too
    expect(lateEvents.some((e) => e.reason === "signal_loss")).toBe(true);
  });

  it("fires trip_overrun once past arrive-by time plus grace", () => {
    const arriveBy = T0 + 20 * 60_000;
    const monitor = new TripMonitor({ thresholds: THRESHOLDS_BY_SENSITIVITY.balanced, arriveByEpochMs: arriveBy });
    monitor.ingestPoint({ lat: 13.0, lon: 80.2, t: T0 });
    const before = monitor.tick(arriveBy + 5 * 60_000); // within 15 min grace
    expect(before.some((e) => e.reason === "trip_overrun")).toBe(false);
    const after = monitor.tick(arriveBy + 16 * 60_000); // past grace
    expect(after.some((e) => e.reason === "trip_overrun")).toBe(true);
  });
});

describe("TripMonitor arrival detection", () => {
  it("recognises arrival only after sustained proximity to the destination", () => {
    const dest = { lat: 13.05, lon: 80.25, t: 0 };
    const monitor = new TripMonitor({ thresholds: THRESHOLDS_BY_SENSITIVITY.balanced, destination: dest });
    monitor.ingestPoint({ lat: 13.049, lon: 80.249, t: T0 }); // passes near, briefly, >80m away
    expect(monitor.checkArrival(T0 + 5_000)).toBe(false);

    // Later, and far enough on, settle exactly at the destination for a sustained window.
    for (let i = 0; i < 7; i++) {
      monitor.ingestPoint({ lat: 13.05, lon: 80.25, t: T0 + 120_000 + i * 10_000 });
    }
    expect(monitor.checkArrival(T0 + 180_000)).toBe(true);
  });
});
