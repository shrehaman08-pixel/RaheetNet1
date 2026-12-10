import type { FleetAgentInput, FleetAgentOutput, VehicleCandidate } from '../types/agents';
import { haversineKm } from '../services/geo';
import type { DataStore } from '../services/store';

export interface FleetAgentDeps {
  store: DataStore;
}

/**
 * Fleet Agent: Tracks vehicle coordinates, payload capacity, wading clearance,
 * wind tolerance, and availability to match the best relief vehicle.
 */
export async function runFleetAgent(
  input: FleetAgentInput,
  deps: FleetAgentDeps,
): Promise<FleetAgentOutput> {
  const vehicles = await deps.store.getAllVehicles();
  const excluded = new Set(input.excludedVehicleIds ?? []);
  const tripEstimateKm = Math.max(
    10,
    Math.round(haversineKm(input.warehouseLocation, input.targetLocation) * 1.3),
  );

  const eligible = vehicles.filter(
    (v) =>
      !excluded.has(v.id) &&
      v.status === 'available' &&
      v.capacityKg >= input.requiredCapacityKg &&
      v.fuelPercent >= 20 &&
      v.rangeKm >= tripEstimateKm * 2,
  );

  if (eligible.length === 0) {
    return {
      availableVehicles: [],
      reason: `No available vehicle meets payload (${input.requiredCapacityKg} kg) and safety range requirements.`,
    };
  }

  const maxHazardFlood = input.hazardZones.reduce(
    (max, h) => (h.active ? Math.max(max, h.floodDepthCm) : max),
    0,
  );
  const needHighClearance = Boolean(input.preferHighClearance || maxHazardFlood >= 20);

  const candidates: VehicleCandidate[] = eligible
    .map((vehicle) => {
      const distanceToWarehouseKm = Math.round(
        haversineKm(vehicle.coordinates, input.warehouseLocation),
      );
      let score = 100 - Math.min(60, distanceToWarehouseKm * 0.5);
      if (needHighClearance) {
        score += vehicle.maxWadingDepthCm * 0.4 + vehicle.maxWindToleranceKmh * 0.2;
      }
      if (vehicle.type === 'suv_4x4' && needHighClearance) {
        score += 15;
      }
      return {
        vehicle,
        distanceToWarehouseKm,
        suitabilityScore: Math.round(score),
      };
    })
    .sort((a, b) => b.suitabilityScore - a.suitabilityScore);

  const selectedVehicle = candidates[0]!.vehicle;

  return {
    availableVehicles: candidates,
    selectedVehicle,
    reason: `Selected ${selectedVehicle.callSign} (${selectedVehicle.type}, ${selectedVehicle.capacityKg} kg cap, ${selectedVehicle.maxWadingDepthCm} cm wading).`,
  };
}
