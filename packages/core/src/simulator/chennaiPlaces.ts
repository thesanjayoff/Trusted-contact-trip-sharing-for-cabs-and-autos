import type { GeoPoint } from "../trip/types.js";

export interface NamedPlace {
  name: string;
  lat: number;
  lon: number;
}

/** Approximate, public landmark coordinates used only to generate plausible
 *  synthetic trips for development and testing. No real traveller data. */
export const CHENNAI_PLACES: NamedPlace[] = [
  { name: "Chennai Central", lat: 13.0827, lon: 80.2754 },
  { name: "T Nagar", lat: 13.0418, lon: 80.2341 },
  { name: "Anna Nagar", lat: 13.0850, lon: 80.2101 },
  { name: "Adyar", lat: 13.0012, lon: 80.2565 },
  { name: "Guindy", lat: 13.0067, lon: 80.2206 },
  { name: "Tambaram", lat: 12.9249, lon: 80.1000 },
  { name: "Velachery", lat: 12.9791, lon: 80.2200 },
  { name: "Siruseri (OMR)", lat: 12.8230, lon: 80.2210 },
  { name: "Koyambedu", lat: 13.0694, lon: 80.1948 },
  { name: "Egmore", lat: 13.0732, lon: 80.2609 },
  { name: "Marina Beach", lat: 13.0500, lon: 80.2824 },
  { name: "Chromepet", lat: 12.9516, lon: 80.1462 },
  { name: "Porur", lat: 13.0339, lon: 80.1567 },
  { name: "Vadapalani", lat: 13.0502, lon: 80.2122 },
  { name: "Besant Nagar", lat: 12.9992, lon: 80.2669 },
];

export function placeToGeoPoint(p: NamedPlace, t: number): GeoPoint {
  return { lat: p.lat, lon: p.lon, t };
}

/** A few known dead zones (flyovers / subway stretches) for signal-loss scenarios. */
export const KNOWN_CHENNAI_DEAD_ZONES = [
  { name: "Koyambedu flyover", lat: 13.0694, lon: 80.1948, radiusMeters: 350, kind: "flyover" as const },
  { name: "Chennai Central subway", lat: 13.0827, lon: 80.2754, radiusMeters: 250, kind: "subway" as const },
  { name: "Kathipara flyover", lat: 13.0083, lon: 80.2017, radiusMeters: 300, kind: "flyover" as const },
];
