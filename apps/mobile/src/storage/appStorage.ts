import AsyncStorage from "@react-native-async-storage/async-storage";
import { DEFAULT_SETTINGS, type AppSettings, type StoredContact, type StoredTrip } from "../types.js";
import { deleteTripSecrets } from "./secrets.js";

/**
 * Local-first storage for everything that ISN'T a secret: settings,
 * contacts (names/numbers the traveller typed in — never uploaded), and
 * trip records with their keys/tokens stripped out (those live in
 * storage/secrets.ts instead, backed by the OS keychain/keystore).
 *
 * Known limitation (documented, not hidden): AsyncStorage itself is not
 * encrypted at rest on either platform. For a first version this is an
 * accepted trade-off for simplicity; a production build should move this
 * to an encrypted database (e.g. SQLCipher) behind the same interface.
 * Secrets never touch this layer, which limits the blast radius of that
 * gap to trip metadata (destination labels, contact names) rather than
 * decryption keys.
 */

const KEYS = {
  settings: "pt_settings",
  contacts: "pt_contacts",
  tripIndex: "pt_trip_index",
  trip: (id: string) => `pt_trip_${id}`,
};

export async function getSettings(): Promise<AppSettings> {
  const raw = await AsyncStorage.getItem(KEYS.settings);
  if (!raw) return DEFAULT_SETTINGS;
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await AsyncStorage.setItem(KEYS.settings, JSON.stringify(settings));
}

export async function getContacts(): Promise<StoredContact[]> {
  const raw = await AsyncStorage.getItem(KEYS.contacts);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export async function saveContacts(contacts: StoredContact[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.contacts, JSON.stringify(contacts));
}

async function getTripIndex(): Promise<string[]> {
  const raw = await AsyncStorage.getItem(KEYS.tripIndex);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function saveTripIndex(ids: string[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.tripIndex, JSON.stringify(ids));
}

export async function saveTrip(trip: StoredTrip): Promise<void> {
  await AsyncStorage.setItem(KEYS.trip(trip.trip.id), JSON.stringify(trip));
  const index = await getTripIndex();
  if (!index.includes(trip.trip.id)) {
    await saveTripIndex([...index, trip.trip.id]);
  }
}

export async function getTrip(id: string): Promise<StoredTrip | null> {
  const raw = await AsyncStorage.getItem(KEYS.trip(id));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function listTrips(): Promise<StoredTrip[]> {
  const index = await getTripIndex();
  const trips = await Promise.all(index.map(getTrip));
  return trips.filter((t): t is StoredTrip => t !== null);
}

export async function getActiveTrip(): Promise<StoredTrip | null> {
  const trips = await listTrips();
  return trips.find((t) => t.trip.status === "active" || t.trip.status === "awaiting_are_you_ok" || t.trip.status === "alert_contacts_notified") ?? null;
}

export async function deleteTrip(id: string): Promise<void> {
  await AsyncStorage.removeItem(KEYS.trip(id));
  const index = await getTripIndex();
  await saveTripIndex(index.filter((tid) => tid !== id));
  await deleteTripSecrets(id);
}

/** Principle: a visible, reachable "delete everything" that actually deletes everything. */
export async function deleteEverything(): Promise<void> {
  const index = await getTripIndex();
  await Promise.all(index.map(deleteTripSecrets));
  await AsyncStorage.multiRemove([KEYS.settings, KEYS.contacts, KEYS.tripIndex, ...index.map(KEYS.trip)]);
}
