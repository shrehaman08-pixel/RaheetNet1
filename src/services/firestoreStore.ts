import crypto from 'node:crypto';
import { Firestore } from '@google-cloud/firestore';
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

/**
 * Production Google Cloud Firestore DataStore.
 * Uses Firestore transactions for atomic inventory reservation and vehicle claims without double booking.
 */
export class FirestoreStore implements DataStore {
  public readonly backendName = 'firestore' as const;
  private readonly db: Firestore;

  constructor(projectId?: string, databaseId?: string, firestoreInstance?: Firestore) {
    this.db =
      firestoreInstance ??
      new Firestore({
        ignoreUndefinedProperties: true,
        ...(projectId ? { projectId } : {}),
        ...(databaseId ? { databaseId } : {}),
      });
  }

  async ensureSeeded(): Promise<void> {
    const whSnap = await this.db.collection('warehouses').limit(1).get();
    if (!whSnap.empty) return;

    const batch = this.db.batch();
    for (const wh of createSeedWarehouses()) {
      batch.set(this.db.collection('warehouses').doc(wh.id), wh);
    }
    for (const v of createSeedVehicles()) {
      batch.set(this.db.collection('vehicles').doc(v.id), v);
    }
    for (const h of createSeedHazards()) {
      batch.set(this.db.collection('hazards').doc(h.id), h);
    }
    await batch.commit();
  }

  async resetDemoData(): Promise<void> {
    const collections = ['requests', 'reservations', 'orders', 'negotiation_logs'];
    for (const col of collections) {
      const snap = await this.db.collection(col).get();
      if (!snap.empty) {
        const batch = this.db.batch();
        for (const doc of snap.docs) batch.delete(doc.ref);
        await batch.commit();
      }
    }

    const batch = this.db.batch();
    for (const wh of createSeedWarehouses()) {
      batch.set(this.db.collection('warehouses').doc(wh.id), wh);
    }
    for (const v of createSeedVehicles()) {
      batch.set(this.db.collection('vehicles').doc(v.id), v);
    }
    for (const h of createSeedHazards()) {
      batch.set(this.db.collection('hazards').doc(h.id), h);
    }
    await batch.commit();
  }

  async createRequest(request: ReliefRequest): Promise<void> {
    await this.db.collection('requests').doc(request.id).set(request);
  }

  async getRequest(id: string): Promise<ReliefRequest | undefined> {
    const doc = await this.db.collection('requests').doc(id).get();
    return doc.exists ? (doc.data() as ReliefRequest) : undefined;
  }

  async updateRequest(
    id: string,
    patch: Partial<ReliefRequest>,
  ): Promise<ReliefRequest | undefined> {
    const ref = this.db.collection('requests').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return undefined;
    const updated: ReliefRequest = {
      ...(snap.data() as ReliefRequest),
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await ref.set(updated);
    return updated;
  }

  async listRequests(page: number, limit: number): Promise<PaginatedResult<ReliefRequest>> {
    const snap = await this.db.collection('requests').get();
    const items = snap.docs
      .map((d) => d.data() as ReliefRequest)
      .sort(
        (a, b) =>
          b.priority.totalScore - a.priority.totalScore || b.createdAt.localeCompare(a.createdAt),
      );
    return paginateArray(items, page, limit);
  }

  async getAllWarehouses(): Promise<Warehouse[]> {
    const snap = await this.db.collection('warehouses').get();
    return snap.docs.map((d) => d.data() as Warehouse);
  }

  async getWarehouse(id: string): Promise<Warehouse | undefined> {
    const doc = await this.db.collection('warehouses').doc(id).get();
    return doc.exists ? (doc.data() as Warehouse) : undefined;
  }

  async listWarehouses(page: number, limit: number): Promise<PaginatedResult<Warehouse>> {
    return paginateArray(await this.getAllWarehouses(), page, limit);
  }

  async reserveInventoryAtomic(
    requestId: string,
    warehouseId: string,
    items: ReservationItemInput[],
  ): Promise<ReservationAttemptResult> {
    return this.db.runTransaction(async (tx) => {
      const whRef = this.db.collection('warehouses').doc(warehouseId);
      const whSnap = await tx.get(whRef);
      if (!whSnap.exists) {
        return {
          success: false,
          shortages: items.map((i) => ({ item: i.item, requested: i.quantity, available: 0 })),
        };
      }

      const wh = whSnap.data() as Warehouse;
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

      tx.set(whRef, wh);
      tx.set(this.db.collection('reservations').doc(reservation.reservationId), reservation);
      return { success: true, reservation, shortages: [] };
    });
  }

  async releaseReservation(reservationId: string): Promise<void> {
    await this.db.runTransaction(async (tx) => {
      const resRef = this.db.collection('reservations').doc(reservationId);
      const resSnap = await tx.get(resRef);
      if (!resSnap.exists) return;

      const reservation = resSnap.data() as InventoryReservation;
      if (reservation.status === 'RELEASED') return;

      const whRef = this.db.collection('warehouses').doc(reservation.warehouseId);
      const whSnap = await tx.get(whRef);
      if (whSnap.exists) {
        const wh = whSnap.data() as Warehouse;
        for (const item of reservation.items) {
          const entry = wh.stock[item.item];
          if (entry) {
            entry.reservedUnits = Math.max(0, entry.reservedUnits - item.quantity);
          }
        }
        tx.set(whRef, wh);
      }

      reservation.status = 'RELEASED';
      tx.set(resRef, reservation);
    });
  }

  async commitReservation(reservationId: string): Promise<void> {
    await this.db.runTransaction(async (tx) => {
      const resRef = this.db.collection('reservations').doc(reservationId);
      const resSnap = await tx.get(resRef);
      if (!resSnap.exists) return;

      const reservation = resSnap.data() as InventoryReservation;
      if (reservation.status !== 'RESERVED') return;

      const whRef = this.db.collection('warehouses').doc(reservation.warehouseId);
      const whSnap = await tx.get(whRef);
      if (whSnap.exists) {
        const wh = whSnap.data() as Warehouse;
        for (const item of reservation.items) {
          const entry = wh.stock[item.item];
          if (entry) {
            entry.totalUnits = Math.max(0, entry.totalUnits - item.quantity);
            entry.reservedUnits = Math.max(0, entry.reservedUnits - item.quantity);
          }
        }
        tx.set(whRef, wh);
      }

      reservation.status = 'COMMITTED';
      tx.set(resRef, reservation);
    });
  }

  async getAllVehicles(): Promise<Vehicle[]> {
    const snap = await this.db.collection('vehicles').get();
    return snap.docs.map((d) => d.data() as Vehicle);
  }

  async getVehicle(id: string): Promise<Vehicle | undefined> {
    const doc = await this.db.collection('vehicles').doc(id).get();
    return doc.exists ? (doc.data() as Vehicle) : undefined;
  }

  async listVehicles(page: number, limit: number): Promise<PaginatedResult<Vehicle>> {
    return paginateArray(await this.getAllVehicles(), page, limit);
  }

  async claimVehicleAtomic(vehicleId: string, orderId: string): Promise<Vehicle | undefined> {
    return this.db.runTransaction(async (tx) => {
      const vRef = this.db.collection('vehicles').doc(vehicleId);
      const vSnap = await tx.get(vRef);
      if (!vSnap.exists) return undefined;
      const v = vSnap.data() as Vehicle;
      if (v.status !== 'available') return undefined;
      const updated: Vehicle = { ...v, status: 'dispatched', assignedOrderId: orderId };
      tx.set(vRef, updated);
      return updated;
    });
  }

  async releaseVehicle(vehicleId: string): Promise<void> {
    await this.db.runTransaction(async (tx) => {
      const vRef = this.db.collection('vehicles').doc(vehicleId);
      const vSnap = await tx.get(vRef);
      if (!vSnap.exists) return;
      const v = vSnap.data() as Vehicle;
      if (v.status === 'broken_down') return;
      const restored: Vehicle = { ...v, status: 'available' };
      delete restored.assignedOrderId;
      tx.set(vRef, restored);
    });
  }

  async updateVehicle(id: string, patch: Partial<Vehicle>): Promise<Vehicle | undefined> {
    const vRef = this.db.collection('vehicles').doc(id);
    const vSnap = await vRef.get();
    if (!vSnap.exists) return undefined;
    const updated: Vehicle = { ...(vSnap.data() as Vehicle), ...patch };
    await vRef.set(updated);
    return updated;
  }

  async getAllHazards(): Promise<HazardZone[]> {
    const snap = await this.db.collection('hazards').get();
    return snap.docs.map((d) => d.data() as HazardZone);
  }

  async listHazards(page: number, limit: number): Promise<PaginatedResult<HazardZone>> {
    return paginateArray(await this.getAllHazards(), page, limit);
  }

  async upsertHazard(hazard: HazardZone): Promise<void> {
    await this.db.collection('hazards').doc(hazard.id).set(hazard);
  }

  async createOrder(order: DeliveryOrder): Promise<void> {
    await this.db.collection('orders').doc(order.id).set(order);
  }

  async getOrder(id: string): Promise<DeliveryOrder | undefined> {
    const doc = await this.db.collection('orders').doc(id).get();
    return doc.exists ? (doc.data() as DeliveryOrder) : undefined;
  }

  async updateOrder(id: string, patch: Partial<DeliveryOrder>): Promise<DeliveryOrder | undefined> {
    const ref = this.db.collection('orders').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return undefined;
    const updated: DeliveryOrder = {
      ...(snap.data() as DeliveryOrder),
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await ref.set(updated);
    return updated;
  }

  async getAllOrders(): Promise<DeliveryOrder[]> {
    const snap = await this.db.collection('orders').get();
    return snap.docs
      .map((d) => d.data() as DeliveryOrder)
      .sort(
        (a, b) =>
          b.priority.totalScore - a.priority.totalScore || b.createdAt.localeCompare(a.createdAt),
      );
  }

  async listOrders(page: number, limit: number): Promise<PaginatedResult<DeliveryOrder>> {
    return paginateArray(await this.getAllOrders(), page, limit);
  }

  async appendNegotiationLogs(entries: NegotiationLogEntry[]): Promise<void> {
    const batch = this.db.batch();
    for (const entry of entries) {
      batch.set(this.db.collection('negotiation_logs').doc(entry.id), entry);
    }
    await batch.commit();
  }

  async listNegotiationLogs(
    page: number,
    limit: number,
    orderId?: string,
  ): Promise<PaginatedResult<NegotiationLogEntry>> {
    const snap = await this.db
      .collection('negotiation_logs')
      .orderBy('createdAt', 'desc')
      .limit(500)
      .get();
    const entries = snap.docs
      .map((d) => d.data() as NegotiationLogEntry)
      .filter((entry) => (!orderId ? true : entry.orderId === orderId));
    return paginateArray(entries, page, limit);
  }
}
