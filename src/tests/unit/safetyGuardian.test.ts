import { describe, expect, it } from 'vitest';
import { runSafetyGuardianAgent } from '../../agents/safetyGuardian';
import type {
  CandidateRoute,
  InventoryReservation,
  ReliefRequest,
  Vehicle,
  Warehouse,
} from '../../types/domain';
import { createSeedWarehouses } from '../../services/demoSeed';

const baseWarehouse: Warehouse = createSeedWarehouses()[0]!;

const baseRequest: ReliefRequest = {
  id: 'req-test',
  rawText: 'Need supplies',
  language: 'en',
  locationName: 'Srikakulam',
  coordinates: { lat: 18.29, lng: 83.89 },
  supplies: [{ item: 'water_liters', quantity: 100, weightKgPerUnit: 1 }],
  totalWeightKg: 500,
  severity: 'medium',
  peopleAffected: 40,
  vulnerableGroups: ['elderly'],
  waitingMinutes: 20,
  summary: 'Test request',
  promptInjectionDetected: false,
  priority: {
    severityScore: 20,
    peopleScore: 16,
    vulnerabilityScore: 5,
    waitingScore: 2,
    totalScore: 43,
    formulaSummary: 'test',
  },
  status: 'PENDING',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const baseVehicle: Vehicle = {
  id: 'veh-1',
  callSign: 'TRUCK-TEST',
  type: 'truck',
  coordinates: { lat: 17.71, lng: 83.28 },
  locationName: 'Vizag',
  capacityKg: 2000,
  maxWadingDepthCm: 35,
  maxWindToleranceKmh: 80,
  fuelPercent: 85,
  rangeKm: 400,
  status: 'available',
};

const baseRoute: CandidateRoute = {
  id: 'rt-1',
  corridorId: 'corr-1',
  name: 'Clear Highway',
  origin: { lat: 17.71, lng: 83.28 },
  destination: { lat: 18.29, lng: 83.89 },
  waypoints: [
    { lat: 17.71, lng: 83.28 },
    { lat: 18.29, lng: 83.89 },
  ],
  distanceKm: 100,
  durationMinutes: 110,
  maxFloodDepthCm: 5,
  maxWindSpeedKmh: 35,
  intersectingHazardIds: [],
  intersectsExtremeHazard: false,
  source: 'demo_corridor',
};

const baseReservation: InventoryReservation = {
  reservationId: 'res-1',
  requestId: 'req-test',
  warehouseId: baseWarehouse.id,
  warehouseName: baseWarehouse.name,
  items: [{ item: 'water_liters', quantity: 100 }],
  status: 'RESERVED',
  createdAt: new Date().toISOString(),
};

describe('runSafetyGuardianAgent', () => {
  it('approves low-risk plan automatically without requiring human approval', () => {
    const { decision } = runSafetyGuardianAgent({
      request: baseRequest,
      warehouse: baseWarehouse,
      vehicle: baseVehicle,
      route: baseRoute,
      reservation: baseReservation,
      weather: [],
      hazardZones: [],
      priorityScore: baseRequest.priority,
    });

    expect(decision.decision).toBe('APPROVED');
    expect(decision.riskLevel).toBe('low');
    expect(decision.requiresHumanApproval).toBe(false);
    expect(decision.violatedRules).toHaveLength(0);
  });

  it('vetoes when route is missing (RULE_NO_ROUTE)', () => {
    const { decision } = runSafetyGuardianAgent({
      request: baseRequest,
      warehouse: baseWarehouse,
      vehicle: baseVehicle,
      route: undefined,
      reservation: baseReservation,
      weather: [],
      hazardZones: [],
      priorityScore: baseRequest.priority,
    });

    expect(decision.decision).toBe('VETOED');
    expect(decision.violatedRules.some((r) => r.ruleId === 'RULE_NO_ROUTE')).toBe(true);
  });

  it('vetoes when route crosses extreme hazard or exceeds vehicle flood clearance', () => {
    const { decision } = runSafetyGuardianAgent({
      request: baseRequest,
      warehouse: baseWarehouse,
      vehicle: baseVehicle,
      route: {
        ...baseRoute,
        maxFloodDepthCm: 55,
        intersectingHazardIds: ['haz-1'],
        intersectsExtremeHazard: true,
      },
      reservation: baseReservation,
      weather: [],
      hazardZones: [],
      priorityScore: baseRequest.priority,
    });

    expect(decision.decision).toBe('VETOED');
    const ruleIds = decision.violatedRules.map((r) => r.ruleId);
    expect(ruleIds).toContain('RULE_HAZARD_INTERSECTION');
    expect(ruleIds).toContain('RULE_FLOOD_CLEARANCE');
  });

  it('vetoes when crosswinds exceed vehicle wind tolerance', () => {
    const { decision } = runSafetyGuardianAgent({
      request: baseRequest,
      warehouse: baseWarehouse,
      vehicle: baseVehicle,
      route: { ...baseRoute, maxWindSpeedKmh: 92 },
      reservation: baseReservation,
      weather: [],
      hazardZones: [],
      priorityScore: baseRequest.priority,
    });

    expect(decision.decision).toBe('VETOED');
    expect(decision.violatedRules.some((r) => r.ruleId === 'RULE_SEVERE_WIND')).toBe(true);
  });

  it('vetoes when cargo exceeds vehicle capacity or fuel reserve is insufficient', () => {
    const { decision } = runSafetyGuardianAgent({
      request: { ...baseRequest, totalWeightKg: 2500 },
      warehouse: baseWarehouse,
      vehicle: { ...baseVehicle, fuelPercent: 15, rangeKm: 120 },
      route: baseRoute,
      reservation: baseReservation,
      weather: [],
      hazardZones: [],
      priorityScore: baseRequest.priority,
    });

    expect(decision.decision).toBe('VETOED');
    const ruleIds = decision.violatedRules.map((r) => r.ruleId);
    expect(ruleIds).toContain('RULE_VEHICLE_CAPACITY');
    expect(ruleIds).toContain('RULE_VEHICLE_FUEL');
  });

  it('vetoes when inventory is not atomically reserved', () => {
    const { decision } = runSafetyGuardianAgent({
      request: baseRequest,
      warehouse: baseWarehouse,
      vehicle: baseVehicle,
      route: baseRoute,
      reservation: { ...baseReservation, status: 'RELEASED' },
      weather: [],
      hazardZones: [],
      priorityScore: baseRequest.priority,
    });

    expect(decision.decision).toBe('VETOED');
    expect(decision.violatedRules.some((r) => r.ruleId === 'RULE_INVENTORY_RESERVED')).toBe(true);
  });

  it('requires human coordinator approval for high-risk passable routes', () => {
    const { decision } = runSafetyGuardianAgent({
      request: baseRequest,
      warehouse: baseWarehouse,
      vehicle: { ...baseVehicle, maxWadingDepthCm: 75, maxWindToleranceKmh: 105 },
      route: {
        ...baseRoute,
        maxFloodDepthCm: 22,
        maxWindSpeedKmh: 68,
        intersectingHazardIds: ['haz-delta-squall'],
        intersectsExtremeHazard: false,
      },
      reservation: baseReservation,
      weather: [],
      hazardZones: [],
      priorityScore: baseRequest.priority,
    });

    expect(decision.decision).toBe('ESCALATE_HUMAN');
    expect(decision.riskLevel).toBe('high');
    expect(decision.requiresHumanApproval).toBe(true);
    expect(decision.violatedRules.some((r) => r.ruleId === 'RULE_HIGH_RISK_HUMAN_GATE')).toBe(true);
  });
});
