import type { CandidateRoute, Coordinates, HazardZone } from '../types/domain';
import { TtlCache } from './cache';
import type { AppConfig } from './config';
import { DEMO_CORRIDORS } from './demoSeed';
import { haversineKm, polylineIntersectsHazard } from './geo';
import { fetchJsonWithRetry } from './httpClient';
import { logger } from './logger';

interface GoogleRoutesApiResponse {
  routes?: Array<{
    distanceMeters?: number;
    duration?: string; // e.g. "5100s"
    polyline?: { encodedPolyline?: string };
    routeLabels?: string[];
  }>;
}

const routeCache = new TtlCache<CandidateRoute[]>(3 * 60 * 1000, 150);

/** Decodes a standard Google Encoded Polyline into lat/lng coordinates. */
export function decodePolyline(encoded: string): Coordinates[] {
  const points: Coordinates[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }

  return points;
}

function parseGoogleDurationMinutes(durationStr: string | undefined): number {
  if (!durationStr) return 60;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(durationStr.trim());
  if (!match?.[1]) return 60;
  return Math.max(1, Math.round(Number(match[1]) / 60));
}

function annotateRouteWithHazards(
  base: Omit<
    CandidateRoute,
    'maxFloodDepthCm' | 'maxWindSpeedKmh' | 'intersectingHazardIds' | 'intersectsExtremeHazard'
  >,
  hazards: HazardZone[],
): CandidateRoute {
  let maxFloodDepthCm = 5;
  let maxWindSpeedKmh = 32;
  const intersectingHazardIds: string[] = [];
  let intersectsExtremeHazard = false;

  for (const h of hazards) {
    if (!h.active) continue;
    const corridorBlocked = h.blockedCorridors.includes(base.corridorId);
    const geoHits = polylineIntersectsHazard(base.waypoints, h);
    if (corridorBlocked || geoHits) {
      intersectingHazardIds.push(h.id);
      maxFloodDepthCm = Math.max(maxFloodDepthCm, h.floodDepthCm);
      maxWindSpeedKmh = Math.max(maxWindSpeedKmh, h.windSpeedKmh);
      if (h.severity === 'extreme' || h.severity === 'severe' || corridorBlocked) {
        intersectsExtremeHazard = true;
      }
    }
  }

  return {
    ...base,
    maxFloodDepthCm,
    maxWindSpeedKmh,
    intersectingHazardIds,
    intersectsExtremeHazard,
  };
}

function buildDemoRoutes(
  origin: Coordinates,
  destination: Coordinates,
  originName: string,
  destinationName: string,
  hazards: HazardZone[],
): CandidateRoute[] {
  const matched = DEMO_CORRIDORS.filter((corridor) => {
    const startMatch =
      corridor.fromLocation.toLowerCase() === originName.toLowerCase() ||
      haversineKm(origin, corridor.waypoints[0]!) < 20;
    const endMatch =
      corridor.toLocation.toLowerCase() === destinationName.toLowerCase() ||
      haversineKm(destination, corridor.waypoints[corridor.waypoints.length - 1]!) < 20;
    return startMatch && endMatch;
  });

  if (matched.length > 0) {
    return matched.map((c, idx) =>
      annotateRouteWithHazards(
        {
          id: `route-${c.id}-${idx + 1}`,
          corridorId: c.id,
          name: c.name,
          origin,
          destination,
          waypoints: c.waypoints,
          distanceKm: c.baseDistanceKm,
          durationMinutes: c.baseDurationMinutes,
          source: 'demo_corridor',
        },
        hazards,
      ),
    );
  }

  if (originName.toLowerCase() === destinationName.toLowerCase()) {
    return [
      annotateRouteWithHazards(
        {
          id: `route-local-${originName.toLowerCase()}`,
          corridorId: `corr-local-${originName.toLowerCase()}`,
          name: `Local Arterial Dispatch (${originName})`,
          origin,
          destination,
          waypoints: [origin, destination],
          distanceKm: 8,
          durationMinutes: 20,
          source: 'demo_corridor',
        },
        hazards,
      ),
    ];
  }

  const destHasDefinedCorridors = DEMO_CORRIDORS.some(
    (c) => c.toLocation.toLowerCase() === destinationName.toLowerCase(),
  );
  if (destHasDefinedCorridors) {
    return [];
  }

  // Fallback synthetic primary + inland detour routes for cities outside seeded corridor network
  const directKm = Math.max(8, Math.round(haversineKm(origin, destination) * 1.25));
  const midPoint: Coordinates = {
    lat: (origin.lat + destination.lat) / 2,
    lng: (origin.lng + destination.lng) / 2,
  };
  const inlandDetourPoint: Coordinates = {
    lat: midPoint.lat + 0.14,
    lng: midPoint.lng - 0.28,
  };

  const primary = annotateRouteWithHazards(
    {
      id: `route-direct-${originName.toLowerCase()}-${destinationName.toLowerCase()}`,
      corridorId: `corr-direct-${originName.toLowerCase()}-${destinationName.toLowerCase()}`,
      name: `Primary Highway (${originName}–${destinationName})`,
      origin,
      destination,
      waypoints: [origin, midPoint, destination],
      distanceKm: directKm,
      durationMinutes: Math.max(15, Math.round(directKm * 1.25)),
      source: 'demo_corridor',
    },
    hazards,
  );

  const inlandKm = Math.round(directKm * 1.28);
  const inland = annotateRouteWithHazards(
    {
      id: `route-inland-${originName.toLowerCase()}-${destinationName.toLowerCase()}`,
      corridorId: `corr-inland-${originName.toLowerCase()}-${destinationName.toLowerCase()}`,
      name: `Inland Elevated Bypass (${originName}–${destinationName})`,
      origin,
      destination,
      waypoints: [origin, inlandDetourPoint, destination],
      distanceKm: inlandKm,
      durationMinutes: Math.max(20, Math.round(inlandKm * 1.2)),
      source: 'demo_corridor',
    },
    hazards,
  );

  return [primary, inland];
}

function routeCacheKey(
  origin: Coordinates,
  destination: Coordinates,
  hazards: HazardZone[],
): string {
  const activeSignature = hazards
    .filter((h) => h.active)
    .map((h) => `${h.id}:${h.floodDepthCm}:${h.blockedCorridors.join(',')}`)
    .sort()
    .join('|');
  return `rt:${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}->${destination.lat.toFixed(
    3,
  )},${destination.lng.toFixed(3)}#${activeSignature}`;
}

export interface RoutesApiOptions {
  fetchImpl?: typeof fetch;
}

export async function computeCandidateRoutes(
  origin: Coordinates,
  destination: Coordinates,
  originName: string,
  destinationName: string,
  hazards: HazardZone[],
  config: AppConfig,
  options: RoutesApiOptions = {},
): Promise<CandidateRoute[]> {
  const key = routeCacheKey(origin, destination, hazards);
  const cached = routeCache.get(key);
  if (cached) {
    return cached.map((r) => ({ ...r, source: 'cache' }));
  }

  if (config.googleMapsServerKey) {
    try {
      const res = await fetchJsonWithRetry<GoogleRoutesApiResponse>(
        'https://routes.googleapis.com/directions/v2:computeRoutes',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': config.googleMapsServerKey,
            'X-Goog-FieldMask':
              'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.routeLabels',
          },
          body: JSON.stringify({
            origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
            destination: {
              location: { latLng: { latitude: destination.lat, longitude: destination.lng } },
            },
            travelMode: 'DRIVE',
            routingPreference: 'TRAFFIC_AWARE',
            computeAlternativeRoutes: true,
          }),
          timeoutMs: 4500,
          maxRetries: 2,
          fetchImpl: options.fetchImpl,
        },
      );

      if (res.routes && res.routes.length > 0) {
        const googleCandidates = res.routes.map((r, index) => {
          const encoded = r.polyline?.encodedPolyline ?? '';
          const waypoints = encoded ? decodePolyline(encoded) : [origin, destination];
          const distanceKm = Math.max(1, Math.round((r.distanceMeters ?? 25000) / 1000));
          const durationMinutes = parseGoogleDurationMinutes(r.duration);
          const isDefault = r.routeLabels?.includes('DEFAULT_ROUTE') || index === 0;

          return annotateRouteWithHazards(
            {
              id: `groute-${index + 1}-${Date.now()}`,
              corridorId: isDefault
                ? `corr-gmaps-primary-${originName.toLowerCase()}`
                : `corr-gmaps-alt-${index}-${originName.toLowerCase()}`,
              name: `${originName}–${destinationName} (${isDefault ? 'Primary Corridor' : `Alt Route ${index}`})`,
              origin,
              destination,
              waypoints,
              encodedPolyline: encoded || undefined,
              distanceKm,
              durationMinutes,
              source: 'google_routes',
            },
            hazards,
          );
        });

        routeCache.set(key, googleCandidates);
        return googleCandidates;
      }
    } catch (err) {
      logger.warn('Google Routes API unavailable; using seeded corridor routes', {
        originName,
        destinationName,
        error: err instanceof Error ? err.message : 'unknown',
      });
    }
  }

  const demoRoutes = buildDemoRoutes(origin, destination, originName, destinationName, hazards);
  routeCache.set(key, demoRoutes);
  return demoRoutes;
}

export function invalidateRoutesCache(): void {
  routeCache.clear();
}
