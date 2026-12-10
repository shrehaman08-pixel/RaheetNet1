import { describe, expect, it } from 'vitest';
import { computePriorityScore } from '../../services/priority';

describe('computePriorityScore', () => {
  it('computes exact breakdown across severity, people, vulnerability, and waiting time', () => {
    const score = computePriorityScore({
      severity: 'high', // 30
      peopleAffected: 64, // round(sqrt(64)*2.5) = 20
      vulnerableGroups: ['infants', 'elderly'], // 7 + 5 = 12
      waitingMinutes: 45, // floor(45/10) = 4
    });

    expect(score.severityScore).toBe(30);
    expect(score.peopleScore).toBe(20);
    expect(score.vulnerabilityScore).toBe(12);
    expect(score.waitingScore).toBe(4);
    expect(score.totalScore).toBe(66);
    expect(score.formulaSummary).toContain('Severity 30/40');
    expect(score.formulaSummary).toContain('People 20/25');
    expect(score.formulaSummary).toContain('Vulnerable 12/20');
    expect(score.formulaSummary).toContain('Waiting 4/15');
  });

  it('caps every component at its maximum weight and deduplicates vulnerable groups', () => {
    const score = computePriorityScore({
      severity: 'critical', // 40
      peopleAffected: 10000, // capped at 25
      vulnerableGroups: ['infants', 'infants', 'injured', 'pregnant', 'elderly', 'disabled'], // capped at 20
      waitingMinutes: 500, // capped at 15
    });

    expect(score.severityScore).toBe(40);
    expect(score.peopleScore).toBe(25);
    expect(score.vulnerabilityScore).toBe(20);
    expect(score.waitingScore).toBe(15);
    expect(score.totalScore).toBe(100);
  });

  it('clamps invalid negative values safely', () => {
    const score = computePriorityScore({
      severity: 'low',
      peopleAffected: -5,
      vulnerableGroups: [],
      waitingMinutes: -20,
    });

    expect(score.severityScore).toBe(10);
    expect(score.peopleScore).toBe(3); // sqrt(1)*2.5 rounded
    expect(score.vulnerabilityScore).toBe(0);
    expect(score.waitingScore).toBe(0);
    expect(score.totalScore).toBe(13);
  });
});
