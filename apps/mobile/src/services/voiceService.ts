import * as Speech from "expo-speech";
import type { Locale } from "@payana/core";

const SPEECH_LANGUAGE: Record<Locale, string> = {
  en: "en-IN",
  ta: "ta-IN",
};

/**
 * Spoken safety prompts — for a traveller who can't look at the screen
 * (phone in a bag, low vision, driving attention elsewhere). Only reads
 * out short, already-translated strings; never a replacement for the
 * visible notification, which always shows regardless of this setting.
 */
export function speak(text: string, locale: Locale) {
  Speech.stop();
  Speech.speak(text, { language: SPEECH_LANGUAGE[locale], rate: 0.95 });
}

export function stopSpeaking() {
  Speech.stop();
}
