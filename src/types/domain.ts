/** Shared domain contracts for the RahatNet emergency relief platform. */

export interface Coordinates {
  lat: number;
  lng: number;
}

export type SupportedLanguage = 'en' | 'hi' | 'te';

export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical';

export type VulnerableGroup = 'infants' | 'elderly' | 'pregnant' | 'disabled' | 'injured';

export type SupplyCategory =
  'water_liters' | 'food_kits' | 'medical_kits' | 'tarpaulins' | 'blankets' | 'baby_formula';

export interface SupplyRequirement {
  item: SupplyCategory;
  quantity: number;
  weightKgPerUnit: number;
}

export interface PriorityBreakdown {
  severityScore: number; // Max 40
  peopleScore: number; // Max 25
  vulnerabilityScore: number; // Max 20
  waitingScore: number; // Max 15
  totalScore: number; // Max 100
  formulaSummary: string;
}

export type RequestStatus =
  | 'PENDING'
  | 'PLANNED'
  | 'AWAITING_APPROVAL'
  | 'DISPATCHED'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'ESCALATED';

export interface ReliefRequest {
  id: string;
  rawText: string;
  language: SupportedLanguage;
  locationName: string;
  coordinates: Coordinates;
  supplies: SupplyRequirement[];
  totalWeightKg: number;
  severity: SeverityLevel;
  peopleAffected: number;
  vulnerableGroups: VulnerableGroup[];
  waitingMinutes: number;
  summary: string;
  promptInjectionDetected: boolean;
  priority: PriorityBreakdown;
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
}

export type HazardType = 'flood' | 'cyclone_wind' | 'landslide' | 'road_closure';
export type HazardSeverity = 'moderate' | 'severe' | 'extreme';

export interface HazardZone {
  id: string;
  name: string;
  center: Coordinates;
  radiusKm: number;
  severity: HazardSeverity;
  hazardType: HazardType;
  floodDepthCm: number;
  windSpeedKmh: number;
  blockedCorridors: string[];
  description: string;
  active: boolean;
  updatedAt: string;
}

export interface WeatherObservation {
  locationId: string;
  locationName: string;
  coordinates: Coordinates;
  temperatureC: number;
  windSpeedKmh: number;
  precipitationMmHr: number;
  condition: string;
  isSevere: boolean;
  source: 'google_weather' | 'demo_simulation' | 'cache';
  observedAt: string;
}

export interface WarehouseInventoryItem {
  item: SupplyCategory;
  totalUnits: number;
  reservedUnits: number;
  weightKgPerUnit: number;
}

export interface Warehouse {
  id: string;
  name: string;
  locationName: string;
  coordinates: Coordinates;
  stock: Record<SupplyCategory, WarehouseInventoryItem>;
}

export interface InventoryReservation {
  reservationId: string;
  requestId: string;
  warehouseId: string;
  warehouseName: string;
  items: Array<{ item: SupplyCategory; quantity: number }>;
  status: 'RESERVED' | 'COMMITTED' | 'RELEASED';
  createdAt: string;
}

export type VehicleType = 'truck' | 'suv_4x4' | 'ambulance' | 'boat_carrier';
export type VehicleStatus = 'available' | 'dispatched' | 'broken_down';

export interface Vehicle {
  id: string;
  callSign: string;
  type: VehicleType;
  coordinates: Coordinates;
  locationName: string;
  capacityKg: number;
  maxWadingDepthCm: number;
  maxWindToleranceKmh: number;
  fuelPercent: number;
  rangeKm: number;
  status: VehicleStatus;
  assignedOrderId?: string;
}

export interface CandidateRoute {
  id: string;
  corridorId: string;
  name: string;
  origin: Coordinates;
  destination: Coordinates;
  waypoints: Coordinates[];
  encodedPolyline?: string;
  distanceKm: number;
  durationMinutes: number;
  maxFloodDepthCm: number;
  maxWindSpeedKmh: number;
  intersectingHazardIds: string[];
  intersectsExtremeHazard: boolean;
  source: 'google_routes' | 'demo_corridor' | 'cache';
}

export type SafetyRuleId =
  | 'RULE_NO_ROUTE'
  | 'RULE_HAZARD_INTERSECTION'
  | 'RULE_FLOOD_CLEARANCE'
  | 'RULE_SEVERE_WIND'
  | 'RULE_VEHICLE_CAPACITY'
  | 'RULE_VEHICLE_FUEL'
  | 'RULE_INVENTORY_RESERVED'
  | 'RULE_HIGH_RISK_HUMAN_GATE';

export interface SafetyRuleViolation {
  ruleId: SafetyRuleId;
  title: string;
  detail: string;
  severity: 'veto' | 'high_risk';
}

export type SafetyRiskLevel = 'low' | 'high' | 'critical';

export interface SafetyDecision {
  decision: 'APPROVED' | 'VETOED' | 'ESCALATE_HUMAN';
  riskLevel: SafetyRiskLevel;
  requiresHumanApproval: boolean;
  violatedRules: SafetyRuleViolation[];
  passedRules: SafetyRuleId[];
  reasons: string[];
}

export type OrderStatus =
  | 'AWAITING_APPROVAL'
  | 'DISPATCHED'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'REJECTED'
  | 'REPLANNING'
  | 'ESCALATED_NO_SAFE_ROUTE';

export interface DeliveryOrder {
  id: string;
  requestId: string;
  locationName: string;
  destination: Coordinates;
  warehouseId: string;
  warehouseName: string;
  vehicleId?: string;
  vehicleCallSign?: string;
  route?: CandidateRoute;
  reservationId?: string;
  supplies: SupplyRequirement[];
  totalWeightKg: number;
  priority: PriorityBreakdown;
  riskLevel: SafetyRiskLevel;
  requiresHumanApproval: boolean;
  status: OrderStatus;
  escalationReason?: string;
  approvedBy?: string;
  negotiationRoundCount: number;
  createdAt: string;
  updatedAt: string;
}

export type AgentActor =
  | 'Intake'
  | 'WeatherSentinel'
  | 'Inventory'
  | 'Fleet'
  | 'Route'
  | 'SafetyGuardian'
  | 'Coordinator'
  | 'HumanCoordinator';

export type NegotiationEntryType =
  | 'INTAKE'
  | 'PROPOSAL'
  | 'VETO'
  | 'REPLAN'
  | 'APPROVED_AUTO'
  | 'AWAITING_APPROVAL'
  | 'HUMAN_APPROVED'
  | 'HUMAN_REJECTED'
  | 'ESCALATED'
  | 'DISRUPTION'
  | 'DELIVERED';

export interface NegotiationLogEntry {
  id: string;
  requestId: string;
  orderId?: string;
  round: number;
  agent: AgentActor;
  entryType: NegotiationEntryType;
  title: string;
  plainLanguageMessage: string;
  violatedRules?: SafetyRuleId[];
  metadata?: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface RoadCorridor {
  id: string;
  name: string;
  fromLocation: string;
  toLocation: string;
  elevationProfile: 'coastal_low' | 'inland_elevated' | 'river_bridge';
  waypoints: Coordinates[];
  baseDistanceKm: number;
  baseDurationMinutes: number;
}
