import type {
  CandidateRoute,
  Coordinates,
  DeliveryOrder,
  HazardZone,
  InventoryReservation,
  NegotiationLogEntry,
  PriorityBreakdown,
  ReliefRequest,
  SafetyDecision,
  SupplyRequirement,
  SupportedLanguage,
  SeverityLevel,
  Vehicle,
  VulnerableGroup,
  Warehouse,
  WeatherObservation,
} from './domain';

/** Typed I/O contracts for all 7 specialized RahatNet agents. */

export interface IntakeAgentInput {
  rawText: string;
  requestId?: string;
  waitingMinutes?: number;
}

export interface IntakeAgentOutput {
  request: ReliefRequest;
  parserSource: 'gemini' | 'deterministic_fallback';
  parsedFields: {
    language: SupportedLanguage;
    locationName: string;
    coordinates: Coordinates;
    severity: SeverityLevel;
    peopleAffected: number;
    vulnerableGroups: VulnerableGroup[];
    supplies: SupplyRequirement[];
    summary: string;
  };
}

export interface WeatherSentinelInput {
  locations: Array<{ id: string; name: string; coordinates: Coordinates }>;
  existingHazards: HazardZone[];
}

export interface WeatherSentinelOutput {
  observations: WeatherObservation[];
  hazardZones: HazardZone[];
  checkedAt: string;
  source: 'google_weather' | 'demo_simulation' | 'cache';
}

export interface InventoryAgentInput {
  requestId: string;
  neededSupplies: SupplyRequirement[];
  targetLocation: Coordinates;
  excludedWarehouseIds?: string[];
  commitReservation?: boolean;
}

export interface WarehouseCandidate {
  warehouse: Warehouse;
  distanceKm: number;
  hasFullStock: boolean;
}

export interface InventoryAgentOutput {
  allocated: boolean;
  selectedWarehouse?: Warehouse;
  reservation?: InventoryReservation;
  shortages: Array<{ item: string; requested: number; available: number }>;
  candidateWarehouses: WarehouseCandidate[];
  reason: string;
}

export interface FleetAgentInput {
  requiredCapacityKg: number;
  warehouseLocation: Coordinates;
  targetLocation: Coordinates;
  hazardZones: HazardZone[];
  excludedVehicleIds?: string[];
  preferHighClearance?: boolean;
}

export interface VehicleCandidate {
  vehicle: Vehicle;
  distanceToWarehouseKm: number;
  suitabilityScore: number;
}

export interface FleetAgentOutput {
  availableVehicles: VehicleCandidate[];
  selectedVehicle?: Vehicle;
  reason: string;
}

export interface RouteAgentInput {
  origin: Coordinates;
  destination: Coordinates;
  originName: string;
  destinationName: string;
  hazardZones: HazardZone[];
  excludedCorridorIds?: string[];
}

export interface RouteAgentOutput {
  candidateRoutes: CandidateRoute[];
  selectedRoute?: CandidateRoute;
  noSafeRoute: boolean;
  reason: string;
}

export interface SafetyGuardianInput {
  request: ReliefRequest;
  warehouse?: Warehouse;
  vehicle?: Vehicle;
  route?: CandidateRoute;
  reservation?: InventoryReservation;
  weather: WeatherObservation[];
  hazardZones: HazardZone[];
  priorityScore: PriorityBreakdown;
}

export interface SafetyGuardianOutput {
  decision: SafetyDecision;
}

export interface CoordinatorSosInput {
  rawText: string;
  waitingMinutes?: number;
}

export interface CoordinatorSosOutput {
  request: ReliefRequest;
  order: DeliveryOrder;
  negotiationLogs: NegotiationLogEntry[];
}

export interface CoordinatorDisruptInput {
  type: 'flood_road' | 'vehicle_breakdown';
  targetId: string; // corridorId or vehicleId
  reason?: string;
  coordinatorId: string;
}

export interface CoordinatorDisruptOutput {
  disruptionSummary: string;
  affectedOrders: DeliveryOrder[];
  negotiationLogs: NegotiationLogEntry[];
}
