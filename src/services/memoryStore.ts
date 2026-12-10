import crypto from 'node:crypto';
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
import { createSeedHazards, createSeedVehicles, createSeedWarehouses } from './demoSeed';
import {
  paginateArray,
  type DataStore,
  type ReservationAttemptResult,
  type ReservationItemInput,
} from './store';

function cloneDeep<T>(value: T): T {
  return structuredClone(value);
}

/**
 * Atomic in-memory store for Demo Mode and deterministic integration tests.
 * Uses a promise-chain mutex so concurrent inventory and fleet reservations cannot double-book.
 */
export class MemoryStore implements DataStore {
  public readonly backendName = 'memory' as const;

  private requests = new Map<string, ReliefRequest>();
  private warehouses = new Map<string, Warehouse>();
  private reservations = new Map<string, InventoryReservation>();
  private vehicles = new Map<string, Vehicle>();
  private hazards = new Map<string, HazardZone>();
  private orders = new Map<string, DeliveryOrder>();
  private negotiationLogs: NegotiationLogEntry[] = [];
  private mutexChain: Promise<void> = Promise.resolve();

  constructor() {
    this.seedInitialState();
  }

  private withLock<T>(fn: () => Promise<T> | T): Promise<T> {
    const next = this.mutexChain.then(() => fn());
    this.mutexChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private seedInitialState(): void {
    this.requests.clear();
    this.warehouses.clear();
    this.reservations.clear();
    this.vehicles.clear();
    this.hazards.clear();
    this.orders.clear();
    this.negotiationLogs = [];

    for (const wh of createSeedWarehouses()) {
      this.warehouses.set(wh.id, wh);
    }
    for (const v of createSeedVehicles()) {
      this.vehicles.set(v.id, v);
    }
    for (const h of createSeedHazards()) {
      this.hazards.set(h.id, h);
    }
  }

  async ensureSeeded(): Promise<void> {
    if (this.warehouses.size === 0) {
      this.seedInitialState();
    }
  }

  async resetDemoData(): Promise<void> {
    await this.withLock(() => {
      this.seedInitialState();
    });
  }

  async createRequest(request: ReliefRequest): Promise<void> {
    this.requests.set(request.id, cloneDeep(request));
  }

  async getRequest(id: string): Promise<ReliefRequest | undefined> {
    const req = this.requests.get(id);
    return req ? cloneDeep(req) : undefined;
  }

  async updateRequest(
    id: string,
    patch: Partial<ReliefRequest>,
  ): Promise<ReliefRequest | undefined> {
    const existing = this.requests.get(id);
    if (!existing) return undefined;
    const updated: ReliefRequest = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.requests.set(id, updated);
    return cloneDeep(updated);
  }

  async listRequests(page: number, limit: number): Promise<PaginatedResult<ReliefRequest>> {
    const sorted = Array.from(this.requests.values())
      .sort(
        (a, b) =>
          b.priority.totalScore - a.priority.totalScore || b.createdAt.localeCompare(a.createdAt),
      )
      .map(cloneDeep);
    return paginateArray(sorted, page, limit);
  }

  async getAllWarehouses(): Promise<Warehouse[]> {
    return Array.from(this.warehouses.values()).map(cloneDeep);
  }

  async getWarehouse(id: string): Promise<Warehouse | undefined> {
    const wh = this.warehouses.get(id);
    return wh ? cloneDeep(wh) : undefined;
  }

  async listWarehouses(page: number, limit: number): Promise<PaginatedResult<Warehouse>> {
    return paginateArray(await this.getAllWarehouses(), page, limit);
  }

  async reserveInventoryAtomic(
    requestId: string,
    warehouseId: string,
    items: ReservationItemInput[],
  ): Promise<ReservationAttemptResult> {
    return this.withLock(() => {
      const wh = this.warehouses.get(warehouseId);
      if (!wh) {
        return {
          success: false,
          shortages: items.map((i) => ({ item: i.item, requested: i.quantity, available: 0 })),
        };
      }

      const shortages: Array<{ item: SupplyCategory; requested: number; available: number }> = [];

      for (const reqItem of items) {
        const stockEntry = wh.stock[reqItem.item];
        const available = stockEntry
          ? Math.max(0, stockEntry.totalUnits - stockEntry.reservedUnits)
          : 0;
        if (available < reqItem.quantity) {
          shortages.push({ item: reqItem.item, requested: reqItem.quantity, available });
        }
      }

      if (shortages.length > 0) {
        return { success: false, shortages };
      }

      for (const reqItem of items) {
        wh.stock[reqItem.item].reservedUnits += reqItem.quantity;
      }

      const reservation: InventoryReservation = {
        reservationId: `res-${crypto.randomUUID().slice(0, 8)}`,
        requestId,
        warehouseId,
        warehouseName: wh.name,
        items: items.map((i) => ({ item: i.item, quantity: i.quantity })),
        status: 'RESERVED',
        createdAt: new Date().toISOString(),
      };

      this.reservations.set(reservation.reservationId, reservation);
      return {
        success: true,
        reservation: cloneDeep(reservation),
        shortages: [],
      };
    });
  }

  async releaseReservation(reservationId: string): Promise<void> {
    await this.withLock(() => {
      const reservation = this.reservations.get(reservationId);
      if (!reservation || reservation.status === 'RELEASED') return;

      const wh = this.warehouses.get(reservation.warehouseId);
      if (wh) {
        for (const item of reservation.items) {
          const stockEntry = wh.stock[item.item];
          if (stockEntry) {
            stockEntry.reservedUnits = Math.max(0, stockEntry.reservedUnits - item.quantity);
          }
        }
      }
      reservation.status = 'RELEASED';
    });
  }

  async commitReservation(reservationId: string): Promise<void> {
    await this.withLock(() => {
      const reservation = this.reservations.get(reservationId);
      if (!reservation || reservation.status !== 'RESERVED') return;

      const wh = this.warehouses.get(reservation.warehouseId);
      if (wh) {
        for (const item of reservation.items) {
          const stockEntry = wh.stock[item.item];
          if (stockEntry) {
            stockEntry.totalUnits = Math.max(0, stockEntry.totalUnits - item.quantity);
            stockEntry.reservedUnits = Math.max(0, stockEntry.reservedUnits - item.quantity);
          }
        }
      }
      reservation.status = 'COMMITTED';
    });
  }

  async getAllVehicles(): Promise<Vehicle[]> {
    return Array.from(this.vehicles.values()).map(cloneDeep);
  }

  async getVehicle(id: string): Promise<Vehicle | undefined> {
    const v = this.vehicles.get(id);
    return v ? cloneDeep(v) : undefined;
  }

  async listVehicles(page: number, limit: number): Promise<PaginatedResult<Vehicle>> {
    return paginateArray(await this.getAllVehicles(), page, limit);
  }

  async claimVehicleAtomic(vehicleId: string, orderId: string): Promise<Vehicle | undefined> {
    return this.withLock(() => {
      const v = this.vehicles.get(vehicleId);
      if (!v || v.status !== 'available') {
        return undefined;
      }
      v.status = 'dispatched';
      v.assignedOrderId = orderId;
      return cloneDeep(v);
    });
  }

  async releaseVehicle(vehicleId: string): Promise<void> {
    await this.withLock(() => {
      const v = this.vehicles.get(vehicleId);
      if (!v || v.status === 'broken_down') return;
      v.status = 'available';
      v.assignedOrderId = undefined;
    });
  }

  async updateVehicle(id: string, patch: Partial<Vehicle>): Promise<Vehicle | undefined> {
    return this.withLock(() => {
      const existing = this.vehicles.get(id);
      if (!existing) return undefined;
      const updated = { ...existing, ...patch };
      this.vehicles.set(id, updated);
      return cloneDeep(updated);
    });
  }

  async getAllHazards(): Promise<HazardZone[]> {
    return Array.from(this.hazards.values()).map(cloneDeep);
  }

  async listHazards(page: number, limit: number): Promise<PaginatedResult<HazardZone>> {
    return paginateArray(await this.getAllHazards(), page, limit);
  }

  async upsertHazard(hazard: HazardZone): Promise<void> {
    this.hazards.set(hazard.id, cloneDeep(hazard));
  }

  async createOrder(order: DeliveryOrder): Promise<void> {
    this.orders.set(order.id, cloneDeep(order));
  }

  async getOrder(id: string): Promise<DeliveryOrder | undefined> {
    const order = this.orders.get(id);
    return order ? cloneDeep(order) : undefined;
  }

  async updateOrder(id: string, patch: Partial<DeliveryOrder>): Promise<DeliveryOrder | undefined> {
    const existing = this.orders.get(id);
    if (!existing) return undefined;
    const updated: DeliveryOrder = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.orders.set(id, updated);
    return cloneDeep(updated);
  }

  async getAllOrders(): Promise<DeliveryOrder[]> {
    return Array.from(this.orders.values())
      .sort(
        (a, b) =>
          b.priority.totalScore - a.priority.totalScore || b.createdAt.localeCompare(a.createdAt),
      )
      .map(cloneDeep);
  }

  async listOrders(page: number, limit: number): Promise<PaginatedResult<DeliveryOrder>> {
    return paginateArray(await this.getAllOrders(), page, limit);
  }

  async appendNegotiationLogs(entries: NegotiationLogEntry[]): Promise<void> {
    for (const entry of entries) {
      this.negotiationLogs.unshift(cloneDeep(entry));
    }
  }

  async listNegotiationLogs(
    page: number,
    limit: number,
    orderId?: string,
  ): Promise<PaginatedResult<NegotiationLogEntry>> {
    const filtered = orderId
      ? this.negotiationLogs.filter((l) => l.orderId === orderId)
      : this.negotiationLogs;
    return paginateArray(filtered.map(cloneDeep), page, limit);
  }
}
