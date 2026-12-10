import crypto from 'node:crypto';
import type {
  CoordinatorDisruptInput,
  CoordinatorDisruptOutput,
  CoordinatorSosInput,
  CoordinatorSosOutput,
} from '../types/agents';
import type {
  DeliveryOrder,
  HazardZone,
  NegotiationLogEntry,
  ReliefRequest,
  SafetyRuleId,
} from '../types/domain';
import type { AppConfig } from '../services/config';
import { DEMO_CORRIDORS } from '../services/demoSeed';
import { summarizeNegotiationWithGemini } from '../services/gemini';
import { invalidateRoutesCache } from '../services/routesApi';
import type { DataStore } from '../services/store';
import { invalidateWeatherCache } from '../services/weatherApi';
import { runFleetAgent } from './fleet';
import { runIntakeAgent } from './intake';
import { runInventoryAgent } from './inventory';
import { runRouteAgent } from './route';
import { runSafetyGuardianAgent } from './safetyGuardian';
import { runWeatherSentinelAgent } from './weatherSentinel';

export interface CoordinatorDeps {
  store: DataStore;
  config: AppConfig;
  fetchImpl?: typeof fetch;
}

function makeLogEntry(partial: Omit<NegotiationLogEntry, 'id' | 'createdAt'>): NegotiationLogEntry {
  return {
    ...partial,
    id: `log-${crypto.randomUUID().slice(0, 8)}`,
    createdAt: new Date().toISOString(),
  };
}

interface NegotiatePlanResult {
  order: DeliveryOrder;
  logs: NegotiationLogEntry[];
}

async function negotiateOrderPlan(
  request: ReliefRequest,
  existingOrderId: string | undefined,
  initialRound: number,
  deps: CoordinatorDeps,
): Promise<NegotiatePlanResult> {
  const logs: NegotiationLogEntry[] = [];
  const orderId = existingOrderId ?? `ord-${crypto.randomUUID().slice(0, 8)}`;

  const existingHazards = await deps.store.getAllHazards();
  const warehouses = await deps.store.getAllWarehouses();

  // Run independent Weather Sentinel and Warehouse Inventory pre-scan in parallel
  const weatherLocations = [
    { id: request.id, name: request.locationName, coordinates: request.coordinates },
    ...warehouses.map((w) => ({ id: w.id, name: w.name, coordinates: w.coordinates })),
  ];

  const [weatherOut, inventoryPreview] = await Promise.all([
    runWeatherSentinelAgent(
      { locations: weatherLocations, existingHazards },
      { config: deps.config, fetchImpl: deps.fetchImpl },
    ),
    runInventoryAgent(
      {
        requestId: request.id,
        neededSupplies: request.supplies,
        targetLocation: request.coordinates,
        commitReservation: false,
      },
      { store: deps.store },
    ),
  ]);

  logs.push(
    makeLogEntry({
      requestId: request.id,
      orderId,
      round: initialRound,
      agent: 'WeatherSentinel',
      entryType: 'PROPOSAL',
      title: 'Parallel weather & hazard scan completed',
      plainLanguageMessage: `Checked ${weatherOut.observations.length} locations (${weatherOut.source}). Detected ${weatherOut.hazardZones.length} active hazard zone(s).`,
    }),
  );

  if (!inventoryPreview.allocated) {
    logs.push(
      makeLogEntry({
        requestId: request.id,
        orderId,
        round: initialRound,
        agent: 'Inventory',
        entryType: 'ESCALATED',
        title: 'Insufficient stock across all warehouses',
        plainLanguageMessage: `Cannot fulfill order: ${inventoryPreview.reason}`,
      }),
    );

    const escalatedOrder: DeliveryOrder = {
      id: orderId,
      requestId: request.id,
      locationName: request.locationName,
      destination: request.coordinates,
      warehouseId: 'none',
      warehouseName: 'Unassigned',
      supplies: request.supplies,
      totalWeightKg: request.totalWeightKg,
      priority: request.priority,
      riskLevel: 'critical',
      requiresHumanApproval: true,
      status: 'ESCALATED_NO_SAFE_ROUTE',
      escalationReason: inventoryPreview.reason,
      negotiationRoundCount: initialRound,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    return { order: escalatedOrder, logs };
  }

  const excludedWarehouseIds: string[] = [];
  const excludedCorridorIds: string[] = [];
  const excludedVehicleIds: string[] = [];
  let preferHighClearance = false;

  const MAX_ROUNDS = 10;
  let round = initialRound;

  for (let attempt = 0; attempt < MAX_ROUNDS; attempt++) {
    round = initialRound + attempt;

    // Step A: Atomic inventory reservation at closest stocked, non-excluded warehouse
    const invOut = await runInventoryAgent(
      {
        requestId: request.id,
        neededSupplies: request.supplies,
        targetLocation: request.coordinates,
        excludedWarehouseIds,
        commitReservation: true,
      },
      { store: deps.store },
    );

    if (!invOut.allocated || !invOut.selectedWarehouse || !invOut.reservation) {
      break;
    }

    const warehouse = invOut.selectedWarehouse;
    const reservation = invOut.reservation;

    // Step B: Run Fleet & Route agents in parallel for this warehouse
    const [fleetOut, routeOut] = await Promise.all([
      runFleetAgent(
        {
          requiredCapacityKg: request.totalWeightKg,
          warehouseLocation: warehouse.coordinates,
          targetLocation: request.coordinates,
          hazardZones: weatherOut.hazardZones,
          excludedVehicleIds,
          preferHighClearance,
        },
        { store: deps.store },
      ),
      runRouteAgent(
        {
          origin: warehouse.coordinates,
          destination: request.coordinates,
          originName: warehouse.locationName,
          destinationName: request.locationName,
          hazardZones: weatherOut.hazardZones,
          excludedCorridorIds,
        },
        { config: deps.config, fetchImpl: deps.fetchImpl },
      ),
    ]);

    const vehicle = fleetOut.selectedVehicle;
    const route = routeOut.selectedRoute;

    logs.push(
      makeLogEntry({
        requestId: request.id,
        orderId,
        round,
        agent: 'Route',
        entryType: attempt === 0 ? 'PROPOSAL' : 'REPLAN',
        title:
          attempt === 0
            ? `Round ${round} plan proposed from ${warehouse.locationName}`
            : `Round ${round} revised plan proposed`,
        plainLanguageMessage:
          `Warehouse: ${warehouse.name}. Vehicle: ${vehicle?.callSign ?? 'None available'}. ` +
          `Route: ${route ? `${route.name} (${route.distanceKm} km, ${route.durationMinutes} min)` : 'No route available'}.`,
      }),
    );

    // Step C: Deterministic Safety Guardian check
    const guardianOut = runSafetyGuardianAgent({
      request,
      warehouse,
      vehicle,
      route,
      reservation,
      weather: weatherOut.observations,
      hazardZones: weatherOut.hazardZones,
      priorityScore: request.priority,
    });

    const decision = guardianOut.decision;

    if (decision.decision === 'VETOED') {
      // Release atomic inventory reservation immediately before trying alternatives
      await deps.store.releaseReservation(reservation.reservationId);

      const violatedIds = decision.violatedRules.map((v) => v.ruleId);
      logs.push(
        makeLogEntry({
          requestId: request.id,
          orderId,
          round,
          agent: 'SafetyGuardian',
          entryType: 'VETO',
          title: `Round ${round} VETOED (${violatedIds.join(', ')})`,
          plainLanguageMessage: decision.reasons.join(' '),
          violatedRules: violatedIds,
        }),
      );

      // Decide what failed so next round makes targeted progress
      const routeFailed = violatedIds.some((id: SafetyRuleId) =>
        ['RULE_NO_ROUTE', 'RULE_HAZARD_INTERSECTION'].includes(id),
      );
      const vehicleFailed = violatedIds.some((id: SafetyRuleId) =>
        [
          'RULE_FLOOD_CLEARANCE',
          'RULE_SEVERE_WIND',
          'RULE_VEHICLE_CAPACITY',
          'RULE_VEHICLE_FUEL',
        ].includes(id),
      );

      if (routeFailed && route) {
        excludedCorridorIds.push(route.corridorId);
      }
      if (vehicleFailed && vehicle) {
        if (
          violatedIds.includes('RULE_FLOOD_CLEARANCE') ||
          violatedIds.includes('RULE_SEVERE_WIND')
        ) {
          preferHighClearance = true;
          // If no alternate vehicle exists for this corridor, exclude the corridor too
          if (fleetOut.availableVehicles.length <= 1 && route) {
            excludedCorridorIds.push(route.corridorId);
          } else {
            excludedVehicleIds.push(vehicle.id);
          }
        } else {
          excludedVehicleIds.push(vehicle.id);
        }
      }

      // If no corridors remain from this warehouse, exclude this warehouse and reset corridor exclusions for next depot
      const remainingCorridorsForWh = routeOut.candidateRoutes.filter(
        (r) => !excludedCorridorIds.includes(r.corridorId),
      );
      if ((routeFailed && remainingCorridorsForWh.length === 0) || !route || !vehicle) {
        excludedWarehouseIds.push(warehouse.id);
      }

      continue;
    }

    // Safety Guardian cleared the route & vehicle; now claim vehicle atomically!
    const claimedVehicle = vehicle
      ? await deps.store.claimVehicleAtomic(vehicle.id, orderId)
      : undefined;

    if (!claimedVehicle) {
      await deps.store.releaseReservation(reservation.reservationId);
      if (vehicle) excludedVehicleIds.push(vehicle.id);
      continue;
    }

    const isHumanGate = decision.requiresHumanApproval;
    const status = isHumanGate ? 'AWAITING_APPROVAL' : 'DISPATCHED';

    // Optional plain-language summary enrichment via Gemini when key is present
    const factualSummary =
      `Order ${orderId} to ${request.locationName} (${request.peopleAffected} affected, priority ${request.priority.totalScore}/100): ` +
      `dispatched from ${warehouse.name} via ${route!.name} using ${claimedVehicle.callSign}. ` +
      `Safety status: ${decision.decision} (${decision.riskLevel} risk). ${decision.reasons.join(' ')}`;

    const geminiSummary = await summarizeNegotiationWithGemini(factualSummary, deps.config, {
      fetchImpl: deps.fetchImpl,
    });

    logs.push(
      makeLogEntry({
        requestId: request.id,
        orderId,
        round,
        agent: 'SafetyGuardian',
        entryType: isHumanGate ? 'AWAITING_APPROVAL' : 'APPROVED_AUTO',
        title: isHumanGate
          ? `Approved with HIGH RISK gate — Awaiting Human Coordinator`
          : `LOW RISK — Autonomously Dispatched`,
        plainLanguageMessage: geminiSummary ?? decision.reasons.join(' '),
        violatedRules: decision.violatedRules.map((v) => v.ruleId),
      }),
    );

    const now = new Date().toISOString();
    const order: DeliveryOrder = {
      id: orderId,
      requestId: request.id,
      locationName: request.locationName,
      destination: request.coordinates,
      warehouseId: warehouse.id,
      warehouseName: warehouse.name,
      vehicleId: claimedVehicle.id,
      vehicleCallSign: claimedVehicle.callSign,
      route,
      reservationId: reservation.reservationId,
      supplies: request.supplies,
      totalWeightKg: request.totalWeightKg,
      priority: request.priority,
      riskLevel: decision.riskLevel,
      requiresHumanApproval: isHumanGate,
      status,
      negotiationRoundCount: round,
      createdAt: now,
      updatedAt: now,
    };

    return { order, logs };
  }

  // No safe route / feasible plan across all warehouses, corridors, and vehicles
  const escalationReason = `No safe route or eligible vehicle exists to reach ${request.locationName} without violating Safety Guardian flood, wind, or corridor hazard rules. Escalated to human emergency command.`;

  logs.push(
    makeLogEntry({
      requestId: request.id,
      orderId,
      round,
      agent: 'Coordinator',
      entryType: 'ESCALATED',
      title: 'No Safe Route Exists — Escalated to Human Command',
      plainLanguageMessage: escalationReason,
    }),
  );

  const now = new Date().toISOString();
  const escalatedOrder: DeliveryOrder = {
    id: orderId,
    requestId: request.id,
    locationName: request.locationName,
    destination: request.coordinates,
    warehouseId: 'none',
    warehouseName: 'Escalated — No Safe Dispatch',
    supplies: request.supplies,
    totalWeightKg: request.totalWeightKg,
    priority: request.priority,
    riskLevel: 'critical',
    requiresHumanApproval: true,
    status: 'ESCALATED_NO_SAFE_ROUTE',
    escalationReason,
    negotiationRoundCount: round,
    createdAt: now,
    updatedAt: now,
  };

  return { order: escalatedOrder, logs };
}

/**
 * Coordinator Agent: Orchestrates Intake, parallel Weather/Inventory/Fleet/Route agents,
 * handles Safety Guardian vetoes, creates and tracks DeliveryOrders, and re-plans live on disruptions.
 */
export async function runCoordinatorSos(
  input: CoordinatorSosInput,
  deps: CoordinatorDeps,
): Promise<CoordinatorSosOutput> {
  await deps.store.ensureSeeded();

  const intakeOut = await runIntakeAgent(
    { rawText: input.rawText, waitingMinutes: input.waitingMinutes },
    { config: deps.config, fetchImpl: deps.fetchImpl },
  );

  const request = intakeOut.request;
  await deps.store.createRequest(request);

  const intakeLog = makeLogEntry({
    requestId: request.id,
    round: 1,
    agent: 'Intake',
    entryType: 'INTAKE',
    title: `Parsed ${request.language.toUpperCase()} SOS (${request.locationName}) — Priority ${request.priority.totalScore}/100`,
    plainLanguageMessage:
      `${request.summary}. Priority breakdown: ${request.priority.formulaSummary}.` +
      (request.promptInjectionDetected
        ? ' [Security: Untrusted command pattern quarantined.]'
        : ''),
  });

  const { order, logs } = await negotiateOrderPlan(request, undefined, 1, deps);

  const requestStatus =
    order.status === 'DISPATCHED'
      ? 'DISPATCHED'
      : order.status === 'AWAITING_APPROVAL'
        ? 'AWAITING_APPROVAL'
        : 'ESCALATED';

  await deps.store.updateRequest(request.id, { status: requestStatus });
  await deps.store.createOrder(order);

  // Attach orderId to intakeLog for easy per-order filtering
  const fullLogs = [{ ...intakeLog, orderId: order.id }, ...logs];
  await deps.store.appendNegotiationLogs(fullLogs);

  return {
    request: { ...request, status: requestStatus },
    order,
    negotiationLogs: fullLogs,
  };
}

/** Applies a live disruption (road flood or vehicle breakdown) and re-plans all impacted orders. */
export async function runCoordinatorDisruption(
  input: CoordinatorDisruptInput,
  deps: CoordinatorDeps,
): Promise<CoordinatorDisruptOutput> {
  await deps.store.ensureSeeded();
  const logs: NegotiationLogEntry[] = [];
  const affectedOrders: DeliveryOrder[] = [];
  let disruptionSummary = '';

  const allOrders = await deps.store.getAllOrders();
  const activeOrders = allOrders.filter((o) =>
    ['DISPATCHED', 'AWAITING_APPROVAL', 'IN_TRANSIT'].includes(o.status),
  );

  let impacted: DeliveryOrder[] = [];

  if (input.type === 'flood_road') {
    const corridor = DEMO_CORRIDORS.find((c) => c.id === input.targetId);
    const corridorName = corridor?.name ?? input.targetId;
    const center = corridor?.waypoints[Math.floor(corridor.waypoints.length / 2)] ?? {
      lat: 17.0,
      lng: 82.0,
    };

    const hazard: HazardZone = {
      id: `haz-disrupt-${input.targetId}`,
      name: `Disruption Flood: ${corridorName}`,
      center,
      radiusKm: 15,
      severity: 'extreme',
      hazardType: 'flood',
      floodDepthCm: 85,
      windSpeedKmh: 95,
      blockedCorridors: [input.targetId],
      description:
        input.reason?.trim() ||
        `Flash flood submerged ${corridorName} (85 cm depth); corridor closed.`,
      active: true,
      updatedAt: new Date().toISOString(),
    };

    await deps.store.upsertHazard(hazard);
    invalidateRoutesCache();
    invalidateWeatherCache();

    disruptionSummary = `Road flooded: ${corridorName}. Re-planning impacted deliveries.`;
    impacted = activeOrders.filter((o) => o.route?.corridorId === input.targetId);
  } else {
    const vehicle = await deps.store.getVehicle(input.targetId);
    if (vehicle) {
      await deps.store.updateVehicle(vehicle.id, {
        status: 'broken_down',
        assignedOrderId: undefined,
      });
    }
    const label = vehicle?.callSign ?? input.targetId;
    disruptionSummary = `Vehicle breakdown: ${label} disabled. Re-planning impacted deliveries.`;
    impacted = activeOrders.filter((o) => o.vehicleId === input.targetId);
  }

  for (const oldOrder of impacted) {
    logs.push(
      makeLogEntry({
        requestId: oldOrder.requestId,
        orderId: oldOrder.id,
        round: oldOrder.negotiationRoundCount + 1,
        agent: 'HumanCoordinator',
        entryType: 'DISRUPTION',
        title: `Live Disruption Triggered (${input.type === 'flood_road' ? 'Road Flooded' : 'Vehicle Breakdown'})`,
        plainLanguageMessage: `${disruptionSummary} Triggered by ${input.coordinatorId}.`,
      }),
    );

    if (oldOrder.reservationId) {
      await deps.store.releaseReservation(oldOrder.reservationId);
    }
    if (oldOrder.vehicleId && input.type !== 'vehicle_breakdown') {
      await deps.store.releaseVehicle(oldOrder.vehicleId);
    }

    const req = await deps.store.getRequest(oldOrder.requestId);
    if (!req) continue;

    const replanned = await negotiateOrderPlan(
      req,
      oldOrder.id,
      oldOrder.negotiationRoundCount + 1,
      deps,
    );

    await deps.store.createOrder({ ...replanned.order, createdAt: oldOrder.createdAt });
    const reqStatus =
      replanned.order.status === 'DISPATCHED'
        ? 'DISPATCHED'
        : replanned.order.status === 'AWAITING_APPROVAL'
          ? 'AWAITING_APPROVAL'
          : 'ESCALATED';
    await deps.store.updateRequest(req.id, { status: reqStatus });

    affectedOrders.push(replanned.order);
    logs.push(...replanned.logs);
  }

  if (impacted.length === 0) {
    logs.push(
      makeLogEntry({
        requestId: 'system',
        round: 1,
        agent: 'HumanCoordinator',
        entryType: 'DISRUPTION',
        title: 'Live Disruption Logged (No Active Orders Affected)',
        plainLanguageMessage: `${disruptionSummary} Active hazard/fleet map updated for future dispatches.`,
      }),
    );
  }

  await deps.store.appendNegotiationLogs(logs);
  return { disruptionSummary, affectedOrders, negotiationLogs: logs };
}

export class OrderStateConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OrderStateConflictError';
  }
}

/** Coordinator approves or rejects an AWAITING_APPROVAL order, or advances delivery status. */
export async function approveOrRejectOrder(
  orderId: string,
  action: 'approve' | 'reject',
  coordinatorUsername: string,
  note: string | undefined,
  deps: CoordinatorDeps,
): Promise<DeliveryOrder | undefined> {
  const order = await deps.store.getOrder(orderId);
  if (!order) return undefined;

  if (order.status !== 'AWAITING_APPROVAL') {
    throw new OrderStateConflictError(
      `Order ${orderId} cannot be ${action}d while in status ${order.status}.`,
    );
  }

  if (action === 'approve') {
    const updated = await deps.store.updateOrder(orderId, {
      status: 'DISPATCHED',
      approvedBy: coordinatorUsername,
      requiresHumanApproval: false,
    });
    await deps.store.updateRequest(order.requestId, { status: 'DISPATCHED' });
    await deps.store.appendNegotiationLogs([
      makeLogEntry({
        requestId: order.requestId,
        orderId,
        round: order.negotiationRoundCount,
        agent: 'HumanCoordinator',
        entryType: 'HUMAN_APPROVED',
        title: `High-Risk Order Approved by ${coordinatorUsername}`,
        plainLanguageMessage:
          note?.trim() ||
          `Coordinator ${coordinatorUsername} approved high-risk dispatch of ${order.vehicleCallSign ?? 'assigned vehicle'} via ${order.route?.name ?? 'assigned route'}.`,
      }),
    ]);
    return updated;
  }

  if (order.reservationId) {
    await deps.store.releaseReservation(order.reservationId);
  }
  if (order.vehicleId) {
    await deps.store.releaseVehicle(order.vehicleId);
  }
  const updated = await deps.store.updateOrder(orderId, {
    status: 'REJECTED',
    approvedBy: coordinatorUsername,
  });
  await deps.store.updateRequest(order.requestId, { status: 'ESCALATED' });
  await deps.store.appendNegotiationLogs([
    makeLogEntry({
      requestId: order.requestId,
      orderId,
      round: order.negotiationRoundCount,
      agent: 'HumanCoordinator',
      entryType: 'HUMAN_REJECTED',
      title: `Order Rejected by ${coordinatorUsername}`,
      plainLanguageMessage:
        note?.trim() ||
        `Coordinator ${coordinatorUsername} rejected dispatch; stock & vehicle released.`,
    }),
  ]);
  return updated;
}

export async function advanceOrderDeliveryStatus(
  orderId: string,
  nextStatus: 'IN_TRANSIT' | 'DELIVERED',
  coordinatorUsername: string,
  deps: CoordinatorDeps,
): Promise<DeliveryOrder | undefined> {
  const order = await deps.store.getOrder(orderId);
  if (!order) return undefined;

  const allowedTransitions: Record<string, Array<'IN_TRANSIT' | 'DELIVERED'>> = {
    DISPATCHED: ['IN_TRANSIT', 'DELIVERED'],
    IN_TRANSIT: ['DELIVERED'],
  };
  const validTargets = allowedTransitions[order.status] ?? [];
  if (!validTargets.includes(nextStatus)) {
    throw new OrderStateConflictError(
      `Cannot transition order ${orderId} from ${order.status} to ${nextStatus}.`,
    );
  }

  if (nextStatus === 'DELIVERED') {
    if (order.reservationId) {
      await deps.store.commitReservation(order.reservationId);
    }
    if (order.vehicleId) {
      await deps.store.releaseVehicle(order.vehicleId);
    }
  }

  const updated = await deps.store.updateOrder(orderId, { status: nextStatus });
  await deps.store.updateRequest(order.requestId, { status: nextStatus });

  if (nextStatus === 'DELIVERED') {
    await deps.store.appendNegotiationLogs([
      makeLogEntry({
        requestId: order.requestId,
        orderId,
        round: order.negotiationRoundCount,
        agent: 'Coordinator',
        entryType: 'DELIVERED',
        title: `Relief Supplies Delivered to ${order.locationName}`,
        plainLanguageMessage: `${order.vehicleCallSign ?? 'Vehicle'} completed delivery to ${order.locationName} (verified by ${coordinatorUsername}). Stock committed and vehicle returned to available fleet.`,
      }),
    ]);
  }

  return updated;
}
