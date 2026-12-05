import { t } from "@payana/core";
import { useSettingsStore } from "../state/settingsStore.js";

/** Reads the active locale from settings and returns a bound translate function. */
export function useT() {
  const locale = useSettingsStore((s) => s.settings.locale);
  return (key: string, vars?: Record<string, string | number>) => t(locale, key, vars);
}

export function useLocale() {
  return useSettingsStore((s) => s.settings.locale);
}
