import * as SecureStore from "expo-secure-store";

/**
 * Secrets (trip keys, relay write tokens) live in the platform keychain/
 * keystore via expo-secure-store — genuinely encrypted at rest, unlike the
 * plain AsyncStorage used for non-secret trip/contact metadata (see
 * storage/appStorage.ts). Each is keyed by trip id so "delete everything"
 * can find and remove them all.
 */

function keyFor(tripId: string, kind: "tripKey" | "writeToken" | "noncePrefix"): string {
  return `ptsecret_${kind}_${tripId}`;
}

export async function saveTripSecret(
  tripId: string,
  kind: "tripKey" | "writeToken" | "noncePrefix",
  valueB64: string
): Promise<void> {
  await SecureStore.setItemAsync(keyFor(tripId, kind), valueB64);
}

export async function getTripSecret(
  tripId: string,
  kind: "tripKey" | "writeToken" | "noncePrefix"
): Promise<string | null> {
  return SecureStore.getItemAsync(keyFor(tripId, kind));
}

export async function deleteTripSecrets(tripId: string): Promise<void> {
  await Promise.all(
    (["tripKey", "writeToken", "noncePrefix"] as const).map((kind) =>
      SecureStore.deleteItemAsync(keyFor(tripId, kind))
    )
  );
}
