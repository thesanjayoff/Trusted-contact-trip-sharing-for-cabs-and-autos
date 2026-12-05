import type { GeoPoint } from "../trip/types.js";

const EARTH_RADIUS_M = 6371000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Great-circle distance between two points, in meters (haversine). */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Shortest distance (meters) from point `p` to the polyline `path`,
 * measured against each segment rather than just the vertices.
 */
export function distanceToPolylineMeters(p: GeoPoint, path: GeoPoint[]): number {
  if (path.length === 0) return Infinity;
  if (path.length === 1) return haversineMeters(p, path[0]);

  let min = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const d = distanceToSegmentMeters(p, path[i], path[i + 1]);
    if (d < min) min = d;
  }
  return min;
}

/** Approximate point-to-segment distance using an equirectangular projection
 *  local to the segment; accurate enough at city scale (a few km). */
function distanceToSegmentMeters(p: GeoPoint, a: GeoPoint, b: GeoPoint): number {
  const latRef = toRad(a.lat);
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * Math.cos(latRef);

  const ax = 0;
  const ay = 0;
  const bx = (b.lon - a.lon) * mPerDegLon;
  const by = (b.lat - a.lat) * mPerDegLat;
  const px = (p.lon - a.lon) * mPerDegLon;
  const py = (p.lat - a.lat) * mPerDegLat;

  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  let t = lenSq === 0 ? 0 : ((px - ax) * abx + (py - ay) * aby) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * abx;
  const cy = ay + t * aby;
  const dx = px - cx;
  const dy = py - cy;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Cumulative distance of consecutive points along the given path, in meters. */
export function pathLengthMeters(path: GeoPoint[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += haversineMeters(path[i - 1], path[i]);
  }
  return total;
}

/** Bearing in degrees from a to b, 0 = north, clockwise. */
export function bearingDegrees(a: GeoPoint, b: GeoPoint): number {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLon = toRad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/** Projects a point `distanceM` along `bearingDeg` (0 = north, clockwise). Flat-earth approximation, fine at city scale. */
export function destinationPoint(origin: GeoPoint, bearingDeg: number, distanceM: number): { lat: number; lon: number } {
  const bearingRad = toRad(bearingDeg);
  const dLat = (distanceM * Math.cos(bearingRad)) / 111320;
  const dLon = (distanceM * Math.sin(bearingRad)) / (111320 * Math.cos(toRad(origin.lat)));
  return { lat: origin.lat + dLat, lon: origin.lon + dLon };
}

export function speedBetweenMps(a: GeoPoint, b: GeoPoint): number {
  const dtS = (b.t - a.t) / 1000;
  if (dtS <= 0) return 0;
  return haversineMeters(a, b) / dtS;
}
