import type { SafetyGuardianInput, SafetyGuardianOutput } from '../types/agents';
import type { SafetyDecision, SafetyRuleId, SafetyRuleViolation } from '../types/domain';

/**
 * Safety Guardian Agent: Deterministic, testable rule engine.
 * Safety decisions are ALWAYS made in code here, never delegated to an LLM.
 */
export function runSafetyGuardianAgent(input: SafetyGuardianInput): SafetyGuardianOutput {
  const violatedRules: SafetyRuleViolation[] = [];
  const passedRules: SafetyRuleId[] = [];

  const { route, vehicle, warehouse, reservation, request } = input;

  // 1. RULE_NO_ROUTE
  if (!route || route.waypoints.length < 2) {
    violatedRules.push({
      ruleId: 'RULE_NO_ROUTE',
      title: 'No Viable Route',
      detail: 'No complete delivery route path is available between warehouse and SOS target.',
      severity: 'veto',
    });
  } else {
    passedRules.push('RULE_NO_ROUTE');
  }

  // 2. RULE_HAZARD_INTERSECTION
  if (route && route.intersectsExtremeHazard) {
    violatedRules.push({
      ruleId: 'RULE_HAZARD_INTERSECTION',
      title: 'Severe Hazard Zone Intersection',
      detail: `Route "${route.name}" crosses active hazard(s) [${route.intersectingHazardIds.join(', ')}] with ${route.maxFloodDepthCm} cm floodwater.`,
      severity: 'veto',
    });
  } else if (route) {
    passedRules.push('RULE_HAZARD_INTERSECTION');
  }

  // 3. RULE_FLOOD_CLEARANCE
  if (route && vehicle && route.maxFloodDepthCm > vehicle.maxWadingDepthCm) {
    violatedRules.push({
      ruleId: 'RULE_FLOOD_CLEARANCE',
      title: 'Flood Wading Limit Exceeded',
      detail: `Route flood depth (${route.maxFloodDepthCm} cm) exceeds ${vehicle.callSign} safe wading limit (${vehicle.maxWadingDepthCm} cm).`,
      severity: 'veto',
    });
  } else if (route && vehicle) {
    passedRules.push('RULE_FLOOD_CLEARANCE');
  }

  // 4. RULE_SEVERE_WIND
  if (
    route &&
    vehicle &&
    (route.maxWindSpeedKmh > vehicle.maxWindToleranceKmh || route.maxWindSpeedKmh > 115)
  ) {
    violatedRules.push({
      ruleId: 'RULE_SEVERE_WIND',
      title: 'Hazardous Crosswind Threshold Exceeded',
      detail: `Route wind speed (${route.maxWindSpeedKmh} km/h) exceeds ${vehicle.callSign} safe limit (${vehicle.maxWindToleranceKmh} km/h).`,
      severity: 'veto',
    });
  } else if (route && vehicle) {
    passedRules.push('RULE_SEVERE_WIND');
  }

  // 5. RULE_VEHICLE_CAPACITY
  if (!vehicle || vehicle.status !== 'available' || request.totalWeightKg > vehicle.capacityKg) {
    violatedRules.push({
      ruleId: 'RULE_VEHICLE_CAPACITY',
      title: 'Vehicle Availability or Payload Failure',
      detail: !vehicle
        ? 'No eligible vehicle assigned.'
        : vehicle.status !== 'available'
          ? `${vehicle.callSign} is currently ${vehicle.status}.`
          : `Cargo weight (${request.totalWeightKg} kg) exceeds ${vehicle.callSign} capacity (${vehicle.capacityKg} kg).`,
      severity: 'veto',
    });
  } else {
    passedRules.push('RULE_VEHICLE_CAPACITY');
  }

  // 6. RULE_VEHICLE_FUEL
  if (vehicle && route && (vehicle.fuelPercent < 20 || vehicle.rangeKm < route.distanceKm * 2)) {
    violatedRules.push({
      ruleId: 'RULE_VEHICLE_FUEL',
      title: 'Insufficient Round-Trip Fuel Reserve',
      detail: `${vehicle.callSign} fuel/range (${vehicle.fuelPercent}%, ${vehicle.rangeKm} km) is insufficient for ${route.distanceKm * 2} km round-trip margin.`,
      severity: 'veto',
    });
  } else if (vehicle && route) {
    passedRules.push('RULE_VEHICLE_FUEL');
  }

  // 7. RULE_INVENTORY_RESERVED
  if (!warehouse || !reservation || reservation.status !== 'RESERVED') {
    violatedRules.push({
      ruleId: 'RULE_INVENTORY_RESERVED',
      title: 'Atomic Inventory Reservation Missing',
      detail: 'Required relief supplies have not been atomically reserved at an origin warehouse.',
      severity: 'veto',
    });
  } else {
    passedRules.push('RULE_INVENTORY_RESERVED');
  }

  const vetoViolations = violatedRules.filter((v) => v.severity === 'veto');
  if (vetoViolations.length > 0) {
    const decision: SafetyDecision = {
      decision: 'VETOED',
      riskLevel: 'critical',
      requiresHumanApproval: true,
      violatedRules,
      passedRules,
      reasons: vetoViolations.map((v) => `${v.ruleId}: ${v.detail}`),
    };
    return { decision };
  }

  // 8. RULE_HIGH_RISK_HUMAN_GATE (Autonomy with limits)
  const moderateFlood = (route?.maxFloodDepthCm ?? 0) >= 15;
  const elevatedWind = (route?.maxWindSpeedKmh ?? 0) >= 60;
  const touchesMinorHazard = (route?.intersectingHazardIds.length ?? 0) > 0;
  const extremePriorityConvoy = request.priority.totalScore >= 92;

  const isHighRisk = moderateFlood || elevatedWind || touchesMinorHazard || extremePriorityConvoy;

  if (isHighRisk) {
    const highRiskReasons: string[] = [];
    if (moderateFlood)
      highRiskReasons.push(`moderate standing water (${route!.maxFloodDepthCm} cm)`);
    if (elevatedWind) highRiskReasons.push(`strong gusts (${route!.maxWindSpeedKmh} km/h)`);
    if (touchesMinorHazard) highRiskReasons.push('active advisory weather band');
    if (extremePriorityConvoy)
      highRiskReasons.push(`critical priority score (${request.priority.totalScore}/100)`);

    violatedRules.push({
      ruleId: 'RULE_HIGH_RISK_HUMAN_GATE',
      title: 'Human Coordinator Sign-Off Required',
      detail: `Plan is passable but classified HIGH RISK due to ${highRiskReasons.join(', ')}.`,
      severity: 'high_risk',
    });

    return {
      decision: {
        decision: 'ESCALATE_HUMAN',
        riskLevel: 'high',
        requiresHumanApproval: true,
        violatedRules,
        passedRules,
        reasons: [
          `High-risk dispatch gate triggered (${highRiskReasons.join(', ')}). Waiting for signed-in human coordinator approval.`,
        ],
      },
    };
  }

  passedRules.push('RULE_HIGH_RISK_HUMAN_GATE');

  return {
    decision: {
      decision: 'APPROVED',
      riskLevel: 'low',
      requiresHumanApproval: false,
      violatedRules: [],
      passedRules,
      reasons: [
        `All ${passedRules.length} deterministic safety rules passed at low risk; cleared for autonomous dispatch.`,
      ],
    },
  };
}
