import type { Coordinates, HazardZone } from '../types/domain';

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Calculates great-circle distance in kilometers between two coordinates. */
export function haversineKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Shortest distance in km from point P to segment AB using local equirectangular projection. */
export function pointToSegmentDistanceKm(p: Coordinates, a: Coordinates, b: Coordinates): number {
  const meanLatRad = toRadians((a.lat + b.lat + p.lat) / 3);
  const kmPerLat = 111.32;
  const kmPerLng = 111.32 * Math.cos(meanLatRad);

  const ax = a.lng * kmPerLng;
  const ay = a.lat * kmPerLat;
  const bx = b.lng * kmPerLng;
  const by = b.lat * kmPerLat;
  const px = p.lng * kmPerLng;
  const py = p.lat * kmPerLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    return Math.hypot(px - ax, py - ay);
  }

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;

  return Math.hypot(px - projX, py - projY);
}

/** Checks whether a polyline of waypoints intersects a circular hazard zone. */
export function polylineIntersectsHazard(waypoints: Coordinates[], hazard: HazardZone): boolean {
  if (!hazard.active || waypoints.length === 0) return false;
  if (waypoints.length === 1) {
    return haversineKm(waypoints[0]!, hazard.center) <= hazard.radiusKm;
  }

  for (let i = 0; i < waypoints.length - 1; i++) {
    const dist = pointToSegmentDistanceKm(hazard.center, waypoints[i]!, waypoints[i + 1]!);
    if (dist <= hazard.radiusKm) {
      return true;
    }
  }
  return false;
}
