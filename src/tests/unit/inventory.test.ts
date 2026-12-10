import { describe, expect, it } from 'vitest';
import { runInventoryAgent } from '../../agents/inventory';
import { MemoryStore } from '../../services/memoryStore';

describe('Inventory Agent & Atomic Double-Booking Prevention', () => {
  it('reserves supplies at the nearest stocked warehouse and releases cleanly', async () => {
    const store = new MemoryStore();
    const out = await runInventoryAgent(
      {
        requestId: 'req-1',
        neededSupplies: [{ item: 'water_liters', quantity: 500, weightKgPerUnit: 1 }],
        targetLocation: { lat: 16.9891, lng: 82.2475 }, // Kakinada -> nearest is Rajahmundry
      },
      { store },
    );

    expect(out.allocated).toBe(true);
    expect(out.selectedWarehouse?.id).toBe('wh-rajahmundry');
    expect(out.reservation).toBeDefined();

    const whAfterReserve = await store.getWarehouse('wh-rajahmundry');
    expect(whAfterReserve?.stock.water_liters.reservedUnits).toBe(500);

    await store.releaseReservation(out.reservation!.reservationId);
    const whAfterRelease = await store.getWarehouse('wh-rajahmundry');
    expect(whAfterRelease?.stock.water_liters.reservedUnits).toBe(0);
  });

  it('prevents double booking under concurrent reservations', async () => {
    const store = new MemoryStore();

    // Wh-rajahmundry has 300 baby_formula, wh-vizag has 250, wh-vijayawada has 400 (total 950).
    // Request 200 units across 6 concurrent requests: only 4 can succeed (one per stocked warehouse
    // except vijayawada can serve two 200-unit requests = 4 total; remaining 2 must fail!).
    const attempts = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        runInventoryAgent(
          {
            requestId: `concurrent-req-${i + 1}`,
            neededSupplies: [{ item: 'baby_formula', quantity: 200, weightKgPerUnit: 1 }],
            targetLocation: { lat: 17.0, lng: 82.0 },
          },
          { store },
        ),
      ),
    );

    const successes = attempts.filter((a) => a.allocated);
    const failures = attempts.filter((a) => !a.allocated);

    expect(successes).toHaveLength(4);
    expect(failures).toHaveLength(2);

    const warehouses = await store.getAllWarehouses();
    for (const wh of warehouses) {
      expect(wh.stock.baby_formula.reservedUnits).toBeLessThanOrEqual(
        wh.stock.baby_formula.totalUnits,
      );
    }
    const totalReserved = warehouses.reduce(
      (sum, wh) => sum + wh.stock.baby_formula.reservedUnits,
      0,
    );
    expect(totalReserved).toBe(800);
  });
});
