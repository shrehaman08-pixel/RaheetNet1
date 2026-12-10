import type { RouteAgentInput, RouteAgentOutput } from '../types/agents';
import type { AppConfig } from '../services/config';
import { computeCandidateRoutes } from '../services/routesApi';

export interface RouteAgentDeps {
  config: AppConfig;
  fetchImpl?: typeof fetch;
}

/**
 * Route Agent: Queries Google Maps Routes API (or seeded corridors in Demo Mode),
 * annotates each route against active HazardZones, and proposes candidate corridors.
 */
export async function runRouteAgent(
  input: RouteAgentInput,
  deps: RouteAgentDeps,
): Promise<RouteAgentOutput> {
  const allCandidates = await computeCandidateRoutes(
    input.origin,
    input.destination,
    input.originName,
    input.destinationName,
    input.hazardZones,
    deps.config,
    { fetchImpl: deps.fetchImpl },
  );

  const excluded = new Set(input.excludedCorridorIds ?? []);
  const remaining = allCandidates.filter((route) => !excluded.has(route.corridorId));

  if (remaining.length === 0) {
    return {
      candidateRoutes: [],
      noSafeRoute: true,
      reason: `All candidate corridors from ${input.originName} to ${input.destinationName} are blocked or excluded.`,
    };
  }

  // Sort by shortest duration first so primary corridor is evaluated before detours,
  // enabling Safety Guardian to explicitly veto unsafe primary corridors during negotiation.
  const sorted = [...remaining].sort((a, b) => a.durationMinutes - b.durationMinutes);
  const safeOptions = sorted.filter((r) => !r.intersectsExtremeHazard);
  const selectedRoute = sorted[0]!;

  return {
    candidateRoutes: sorted,
    selectedRoute,
    noSafeRoute: safeOptions.length === 0,
    reason: selectedRoute.intersectsExtremeHazard
      ? `Fastest route ${selectedRoute.name} intersects active hazard (${selectedRoute.maxFloodDepthCm} cm flood, ${selectedRoute.maxWindSpeedKmh} km/h wind); submitting for Safety Guardian review.`
      : `Proposed ${selectedRoute.name} (${selectedRoute.distanceKm} km, ${selectedRoute.durationMinutes} min, ${selectedRoute.maxFloodDepthCm} cm max water).`,
  };
}
