import type {
  InventoryAgentInput,
  InventoryAgentOutput,
  WarehouseCandidate,
} from '../types/agents';
import { haversineKm } from '../services/geo';
import type { DataStore } from '../services/store';

export interface InventoryAgentDeps {
  store: DataStore;
}

/**
 * Inventory Agent: Evaluates warehouse stock across the network and atomically
 * reserves required supplies without double booking.
 */
export async function runInventoryAgent(
  input: InventoryAgentInput,
  deps: InventoryAgentDeps,
): Promise<InventoryAgentOutput> {
  const warehouses = await deps.store.getAllWarehouses();
  const excluded = new Set(input.excludedWarehouseIds ?? []);

  const candidates: WarehouseCandidate[] = warehouses
    .filter((wh) => !excluded.has(wh.id))
    .map((warehouse) => {
      const hasFullStock = input.neededSupplies.every((req) => {
        const entry = warehouse.stock[req.item];
        const available = entry ? Math.max(0, entry.totalUnits - entry.reservedUnits) : 0;
        return available >= req.quantity;
      });
      return {
        warehouse,
        distanceKm: Math.round(haversineKm(warehouse.coordinates, input.targetLocation)),
        hasFullStock,
      };
    })
    .sort((a, b) => {
      if (a.hasFullStock !== b.hasFullStock) return a.hasFullStock ? -1 : 1;
      return a.distanceKm - b.distanceKm;
    });

  const fullyStocked = candidates.filter((c) => c.hasFullStock);
  if (fullyStocked.length === 0) {
    const closest = candidates[0]?.warehouse;
    const shortages = input.neededSupplies
      .map((req) => {
        const entry = closest?.stock[req.item];
        const available = entry ? Math.max(0, entry.totalUnits - entry.reservedUnits) : 0;
        return { item: req.item, requested: req.quantity, available };
      })
      .filter((s) => s.available < s.requested);

    return {
      allocated: false,
      shortages,
      candidateWarehouses: candidates,
      reason: 'No non-excluded warehouse has sufficient unreserved stock for all requested items.',
    };
  }

  if (input.commitReservation === false) {
    return {
      allocated: true,
      selectedWarehouse: fullyStocked[0]!.warehouse,
      shortages: [],
      candidateWarehouses: candidates,
      reason: `Candidate warehouse ${fullyStocked[0]!.warehouse.name} verified (${fullyStocked[0]!.distanceKm} km away).`,
    };
  }

  const reservationItems = input.neededSupplies.map((s) => ({
    item: s.item,
    quantity: s.quantity,
  }));

  for (const candidate of fullyStocked) {
    const attempt = await deps.store.reserveInventoryAtomic(
      input.requestId,
      candidate.warehouse.id,
      reservationItems,
    );
    if (attempt.success && attempt.reservation) {
      return {
        allocated: true,
        selectedWarehouse: candidate.warehouse,
        reservation: attempt.reservation,
        shortages: [],
        candidateWarehouses: candidates,
        reason: `Reserved supplies atomically at ${candidate.warehouse.name} (${candidate.distanceKm} km away).`,
      };
    }
  }

  return {
    allocated: false,
    shortages: input.neededSupplies.map((s) => ({
      item: s.item,
      requested: s.quantity,
      available: 0,
    })),
    candidateWarehouses: candidates,
    reason: 'Concurrent reservations depleted available warehouse stock before lock completion.',
  };
}
