import { describe, it, expect } from "vitest";
import { encodeTripUpdate, decodeTripUpdate, type TripUpdatePayload } from "../src/trip/payload.js";

const sample: TripUpdatePayload = {
  v: 1,
  lat: 13.08,
  lon: 80.27,
  t: 1_700_000_000_000,
  status: "active",
  destinationLabel: "Tambaram",
  vehicle: { vehicleType: "auto" },
  sharingExpiresAt: 1_700_000_000_000 + 3_600_000,
};

describe("TripUpdatePayload", () => {
  it("round-trips through encode/decode", () => {
    const decoded = decodeTripUpdate(encodeTripUpdate(sample));
    expect(decoded).toEqual(sample);
  });

  it("rejects malformed or non-v1 JSON", () => {
    expect(decodeTripUpdate("not json")).toBeNull();
    expect(decodeTripUpdate(JSON.stringify({ ...sample, v: 2 }))).toBeNull();
    expect(decodeTripUpdate(JSON.stringify({ lat: 1 }))).toBeNull();
  });
});
