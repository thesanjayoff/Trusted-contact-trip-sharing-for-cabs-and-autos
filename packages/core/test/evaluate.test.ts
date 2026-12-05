import { describe, it, expect } from "vitest";
import { runEvaluation, precisionRecall } from "../src/simulator/evaluate.js";

describe("simulator evaluation harness", () => {
  it("achieves reasonable precision and recall at balanced sensitivity", () => {
    const report = runEvaluation("balanced", 12);
    for (const stat of report.ruleStats) {
      const { precision, recall } = precisionRecall(stat);
      if (precision !== null) {
        expect(precision, `${stat.reason} precision too low`).toBeGreaterThanOrEqual(0.7);
      }
      if (recall !== null) {
        expect(recall, `${stat.reason} recall too low`).toBeGreaterThanOrEqual(0.7);
      }
    }
    expect(report.falseAlarmsPer100Trips).toBeLessThan(40);
  });

  it("careful sensitivity never has lower recall than relaxed, for the same rule", () => {
    const careful = runEvaluation("careful", 10);
    const relaxed = runEvaluation("relaxed", 10);
    for (const reason of ["route_deviation", "unexpected_stop", "signal_loss"] as const) {
      const c = precisionRecall(careful.ruleStats.find((s) => s.reason === reason)!).recall ?? 0;
      const r = precisionRecall(relaxed.ruleStats.find((s) => s.reason === reason)!).recall ?? 0;
      expect(c).toBeGreaterThanOrEqual(r - 0.01);
    }
  });
});
