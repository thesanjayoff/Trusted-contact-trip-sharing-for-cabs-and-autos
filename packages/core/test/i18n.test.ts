import { describe, it, expect } from "vitest";
import { t, MESSAGES } from "../src/i18n/index.js";

function collectKeys(obj: unknown, prefix = ""): string[] {
  if (typeof obj !== "object" || obj === null) return [prefix];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
    collectKeys(v, prefix ? `${prefix}.${k}` : k)
  );
}

describe("i18n", () => {
  it("has the same key set in English and Tamil", () => {
    const enKeys = collectKeys(MESSAGES.en).sort();
    const taKeys = collectKeys(MESSAGES.ta).sort();
    expect(taKeys).toEqual(enKeys);
  });

  it("interpolates variables", () => {
    expect(t("en", "common.lastUpdated", { time: "2 min ago" })).toBe("Last updated 2 min ago");
    expect(t("ta", "sharing.activeIndicator", { count: 3 })).toContain("3");
  });

  it("falls back to English for an unknown locale key path gracefully", () => {
    expect(t("en", "does.not.exist")).toBe("does.not.exist");
  });
});
