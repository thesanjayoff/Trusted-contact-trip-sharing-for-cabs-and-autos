import en from "./en.json" with { type: "json" };
import ta from "./ta.json" with { type: "json" };
import type { Locale } from "../config/appConfig.js";

export const MESSAGES: Record<Locale, Record<string, unknown>> = { en, ta };

function getPath(obj: unknown, path: string[]): unknown {
  let cur: unknown = obj;
  for (const key of path) {
    if (typeof cur !== "object" || cur === null) return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

export function t(
  locale: Locale,
  key: string,
  vars?: Record<string, string | number>
): string {
  const path = key.split(".");
  let value = getPath(MESSAGES[locale], path);
  if (typeof value !== "string") {
    value = getPath(MESSAGES.en, path);
  }
  if (typeof value !== "string") {
    return key;
  }
  if (!vars) return value;
  return value.replace(/\{\{(\w+)\}\}/g, (_, name) =>
    name in vars ? String(vars[name]) : `{{${name}}}`
  );
}
