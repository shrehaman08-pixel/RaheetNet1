import type {
  DeliveryOrder,
  HazardZone,
  InventoryReservation,
  NegotiationLogEntry,
  PaginatedResult,
  ReliefRequest,
  SupplyCategory,
  Vehicle,
  Warehouse,
} from '../types/domain';

export interface ReservationItemInput {
  item: SupplyCategory;
  quantity: number;
}

export interface ReservationAttemptResult {
  success: boolean;
  reservation?: InventoryReservation;
  shortages: Array<{ item: SupplyCategory; requested: number; available: number }>;
}

/** Persistence abstraction backed by either Firestore (production) or atomic MemoryStore (Demo Mode). */
export interface DataStore {
  readonly backendName: 'firestore' | 'memory';
  ensureSeeded(): Promise<void>;
  resetDemoData(): Promise<void>;

  // Requests
  createRequest(request: ReliefRequest): Promise<void>;
  getRequest(id: string): Promise<ReliefRequest | undefined>;
  updateRequest(id: string, patch: Partial<ReliefRequest>): Promise<ReliefRequest | undefined>;
  listRequests(page: number, limit: number): Promise<PaginatedResult<ReliefRequest>>;

  // Warehouses & atomic inventory reservation
  getAllWarehouses(): Promise<Warehouse[]>;
  getWarehouse(id: string): Promise<Warehouse | undefined>;
  listWarehouses(page: number, limit: number): Promise<PaginatedResult<Warehouse>>;
  reserveInventoryAtomic(
    requestId: string,
    warehouseId: string,
    items: ReservationItemInput[],
  ): Promise<ReservationAttemptResult>;
  releaseReservation(reservationId: string): Promise<void>;
  commitReservation(reservationId: string): Promise<void>;

  // Fleet
  getAllVehicles(): Promise<Vehicle[]>;
  getVehicle(id: string): Promise<Vehicle | undefined>;
  listVehicles(page: number, limit: number): Promise<PaginatedResult<Vehicle>>;
  claimVehicleAtomic(vehicleId: string, orderId: string): Promise<Vehicle | undefined>;
  releaseVehicle(vehicleId: string): Promise<void>;
  updateVehicle(id: string, patch: Partial<Vehicle>): Promise<Vehicle | undefined>;

  // Hazards
  getAllHazards(): Promise<HazardZone[]>;
  listHazards(page: number, limit: number): Promise<PaginatedResult<HazardZone>>;
  upsertHazard(hazard: HazardZone): Promise<void>;

  // Orders
  createOrder(order: DeliveryOrder): Promise<void>;
  getOrder(id: string): Promise<DeliveryOrder | undefined>;
  updateOrder(id: string, patch: Partial<DeliveryOrder>): Promise<DeliveryOrder | undefined>;
  listOrders(page: number, limit: number): Promise<PaginatedResult<DeliveryOrder>>;
  getAllOrders(): Promise<DeliveryOrder[]>;

  // Negotiation log
  appendNegotiationLogs(entries: NegotiationLogEntry[]): Promise<void>;
  listNegotiationLogs(
    page: number,
    limit: number,
    orderId?: string,
  ): Promise<PaginatedResult<NegotiationLogEntry>>;
}

export function paginateArray<T>(items: T[], page: number, limit: number): PaginatedResult<T> {
  const safeLimit = Math.max(1, Math.min(50, limit));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const safePage = Math.max(1, Math.min(page, totalPages));
  const start = (safePage - 1) * safeLimit;
  return {
    items: items.slice(start, start + safeLimit),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages,
  };
}
