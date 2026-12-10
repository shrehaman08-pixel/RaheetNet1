import type { NegotiationEntryType, OrderStatus, VehicleStatus } from '../../types/domain';

interface StatusBadgeProps {
  kind: 'order' | 'vehicle' | 'log';
  value: OrderStatus | VehicleStatus | NegotiationEntryType;
}

interface BadgeVisual {
  icon: string;
  label: string;
  className: string;
}

const ORDER_MAP: Record<OrderStatus, BadgeVisual> = {
  DISPATCHED: { icon: '✓', label: 'Dispatched', className: 'badge badge-ok' },
  IN_TRANSIT: { icon: '🚚', label: 'In Transit', className: 'badge badge-info' },
  DELIVERED: { icon: '📦', label: 'Delivered', className: 'badge badge-ok' },
  AWAITING_APPROVAL: {
    icon: '⚠',
    label: 'High Risk — Awaiting Approval',
    className: 'badge badge-warn',
  },
  REJECTED: { icon: '✕', label: 'Rejected', className: 'badge badge-danger' },
  REPLANNING: { icon: '↻', label: 'Re-planning', className: 'badge badge-info' },
  ESCALATED_NO_SAFE_ROUTE: {
    icon: '⛔',
    label: 'Escalated — No Safe Route',
    className: 'badge badge-escalate',
  },
};

const VEHICLE_MAP: Record<VehicleStatus, BadgeVisual> = {
  available: { icon: '✓', label: 'Available', className: 'badge badge-ok' },
  dispatched: { icon: '🚚', label: 'Dispatched', className: 'badge badge-info' },
  broken_down: { icon: '✕', label: 'Broken Down', className: 'badge badge-danger' },
};

const LOG_MAP: Record<NegotiationEntryType, BadgeVisual> = {
  INTAKE: { icon: '📩', label: 'SOS Intake', className: 'badge badge-info' },
  PROPOSAL: { icon: '🧭', label: 'Proposal', className: 'badge badge-info' },
  VETO: { icon: '✕', label: 'Safety Veto', className: 'badge badge-danger' },
  REPLAN: { icon: '↻', label: 'Revised Plan', className: 'badge badge-warn' },
  APPROVED_AUTO: { icon: '✓', label: 'Auto-Dispatched (Low Risk)', className: 'badge badge-ok' },
  AWAITING_APPROVAL: {
    icon: '⚠',
    label: 'High Risk — Needs Approval',
    className: 'badge badge-warn',
  },
  HUMAN_APPROVED: { icon: '✓', label: 'Human Approved', className: 'badge badge-ok' },
  HUMAN_REJECTED: { icon: '✕', label: 'Human Rejected', className: 'badge badge-danger' },
  ESCALATED: { icon: '⛔', label: 'Escalated', className: 'badge badge-escalate' },
  DISRUPTION: { icon: '🌊', label: 'Live Disruption', className: 'badge badge-danger' },
  DELIVERED: { icon: '📦', label: 'Delivered', className: 'badge badge-ok' },
};

/** Renders accessible status pills using both explicit words and icon symbols (never color alone). */
export function StatusBadge({ kind, value }: StatusBadgeProps) {
  let visual: BadgeVisual;
  if (kind === 'order') {
    visual = ORDER_MAP[value as OrderStatus];
  } else if (kind === 'vehicle') {
    visual = VEHICLE_MAP[value as VehicleStatus];
  } else {
    visual = LOG_MAP[value as NegotiationEntryType];
  }

  return (
    <span className={visual.className}>
      <span aria-hidden="true">{visual.icon}</span>
      <span>{visual.label}</span>
    </span>
  );
}
