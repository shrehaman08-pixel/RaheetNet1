import type { PriorityBreakdown, SeverityLevel, VulnerableGroup } from '../types/domain';

const SEVERITY_POINTS: Record<SeverityLevel, number> = {
  low: 10,
  medium: 20,
  high: 30,
  critical: 40,
};

const VULNERABLE_GROUP_POINTS: Record<VulnerableGroup, number> = {
  infants: 7,
  injured: 7,
  pregnant: 6,
  elderly: 5,
  disabled: 5,
};

export interface PriorityInput {
  severity: SeverityLevel;
  peopleAffected: number;
  vulnerableGroups: VulnerableGroup[];
  waitingMinutes: number;
}

/**
 * Computes a transparent, deterministic Fair Priority Score (0–100):
 * - Severity (0–40): low=10, medium=20, high=30, critical=40
 * - People affected (0–25): min(25, round(sqrt(peopleAffected) * 2.5))
 * - Vulnerable groups (0–20): weighted sum across unique vulnerable groups, capped at 20
 * - Waiting time (0–15): min(15, floor(waitingMinutes / 10))
 */
export function computePriorityScore(input: PriorityInput): PriorityBreakdown {
  const safePeople = Math.max(1, Math.min(100000, Math.round(input.peopleAffected)));
  const safeWaiting = Math.max(0, Math.round(input.waitingMinutes));
  const uniqueGroups = Array.from(new Set(input.vulnerableGroups));

  const severityScore = SEVERITY_POINTS[input.severity];
  const peopleScore = Math.min(25, Math.round(Math.sqrt(safePeople) * 2.5));
  const rawVulnerability = uniqueGroups.reduce(
    (sum, group) => sum + (VULNERABLE_GROUP_POINTS[group] ?? 0),
    0,
  );
  const vulnerabilityScore = Math.min(20, rawVulnerability);
  const waitingScore = Math.min(15, Math.floor(safeWaiting / 10));

  const totalScore = severityScore + peopleScore + vulnerabilityScore + waitingScore;
  const formulaSummary =
    `Severity ${severityScore}/40 (${input.severity}) + ` +
    `People ${peopleScore}/25 (${safePeople} affected) + ` +
    `Vulnerable ${vulnerabilityScore}/20 (${uniqueGroups.length > 0 ? uniqueGroups.join(', ') : 'none'}) + ` +
    `Waiting ${waitingScore}/15 (${safeWaiting}m)`;

  return {
    severityScore,
    peopleScore,
    vulnerabilityScore,
    waitingScore,
    totalScore,
    formulaSummary,
  };
}
