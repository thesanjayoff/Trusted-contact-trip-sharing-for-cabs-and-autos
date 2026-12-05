import * as SMS from "expo-sms";
import { APP_NAME } from "@payana/core";

/**
 * One-tap "send my location by SMS" for when data is unavailable. Uses the
 * platform's own SMS composer with the traveller's own SIM — this app never
 * sends SMS itself and has no messaging provider integration, so there is
 * always an explicit tap before anything goes out.
 */
export async function sendLocationBySms(
  phoneNumbers: string[],
  lat: number,
  lon: number,
  vehicleDescription: string,
  atTime: Date = new Date()
): Promise<"sent" | "cancelled" | "unavailable"> {
  const available = await SMS.isAvailableAsync();
  if (!available) return "unavailable";
  const body = `${APP_NAME} trip update: I'm near ${lat.toFixed(5)}, ${lon.toFixed(5)} as of ${atTime.toLocaleTimeString()}. Vehicle: ${vehicleDescription}. Maps: https://maps.google.com/?q=${lat},${lon}`;
  const { result } = await SMS.sendSMSAsync(phoneNumbers, body);
  return result === "sent" ? "sent" : "cancelled";
}
