import type { DeliveryOrder, PaginatedResult } from '../../types/domain';
import { StatusBadge } from './StatusBadge';

interface OrdersPanelProps {
  ordersPage: PaginatedResult<DeliveryOrder>;
  authenticated: boolean;
  busyOrderId: string | null;
  onPageChange: (page: number) => void;
  onApprove: (orderId: string) => Promise<void>;
  onReject: (orderId: string) => Promise<void>;
  onAdvanceStatus: (orderId: string, status: 'IN_TRANSIT' | 'DELIVERED') => Promise<void>;
}

/** Displays relief delivery orders sorted by Fair Priority Score with full score breakdown and human approval gates. */
export function OrdersPanel({
  ordersPage,
  authenticated,
  busyOrderId,
  onPageChange,
  onApprove,
  onReject,
  onAdvanceStatus,
}: OrdersPanelProps) {
  return (
    <section id="orders-section" className="card" aria-labelledby="orders-heading">
      <div className="card-title">
        <h2 id="orders-heading" style={{ margin: 0, fontSize: '1.15rem' }}>
          4. Relief Orders &amp; Fair Priority Breakdown
        </h2>
        <span className="badge badge-info">
          <span aria-hidden="true">⚖</span>
          <span>{ordersPage.total} Total Orders</span>
        </span>
      </div>

      <p className="helper-text">
        Low-risk orders auto-dispatch immediately. High-risk orders pause for signed-in human
        coordinator sign-off.
      </p>

      {ordersPage.items.length === 0 ? (
        <div className="alert-box alert-info" role="status">
          No active relief orders yet. Submit an SOS message above to start multi-agent negotiation.
        </div>
      ) : (
        <div>
          {ordersPage.items.map((order) => (
            <article
              key={order.id}
              className="order-card"
              aria-label={`Order ${order.id} for ${order.locationName}`}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  alignItems: 'center',
                }}
              >
                <div>
                  <strong>
                    {order.locationName} ({order.id})
                  </strong>{' '}
                  <span className="badge badge-info" style={{ marginLeft: '0.35rem' }}>
                    <span aria-hidden="true">★</span>
                    <span>Priority {order.priority.totalScore}/100</span>
                  </span>
                </div>
                <StatusBadge kind="order" value={order.status} />
              </div>

              <div className="priority-grid" aria-label="Fair priority score breakdown">
                <div className="priority-cell">
                  <div>Severity: {order.priority.severityScore}/40</div>
                  <div className="priority-bar-track">
                    <div
                      className="priority-bar-fill"
                      style={{ width: `${(order.priority.severityScore / 40) * 100}%` }}
                    />
                  </div>
                </div>
                <div className="priority-cell">
                  <div>Affected: {order.priority.peopleScore}/25</div>
                  <div className="priority-bar-track">
                    <div
                      className="priority-bar-fill"
                      style={{ width: `${(order.priority.peopleScore / 25) * 100}%` }}
                    />
                  </div>
                </div>
                <div className="priority-cell">
                  <div>Vulnerable: {order.priority.vulnerabilityScore}/20</div>
                  <div className="priority-bar-track">
                    <div
                      className="priority-bar-fill"
                      style={{ width: `${(order.priority.vulnerabilityScore / 20) * 100}%` }}
                    />
                  </div>
                </div>
                <div className="priority-cell">
                  <div>Waiting: {order.priority.waitingScore}/15</div>
                  <div className="priority-bar-track">
                    <div
                      className="priority-bar-fill"
                      style={{ width: `${(order.priority.waitingScore / 15) * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              <p className="helper-text" style={{ marginTop: '0.5rem', marginBottom: '0.4rem' }}>
                <strong>Breakdown:</strong> {order.priority.formulaSummary}
              </p>

              <p style={{ margin: '0.25rem 0', fontSize: '0.9rem' }}>
                <strong>Dispatch Plan:</strong> Warehouse: {order.warehouseName} | Vehicle:{' '}
                {order.vehicleCallSign ?? 'None'} | Weight: {order.totalWeightKg} kg | Risk:{' '}
                <strong>{order.riskLevel.toUpperCase()}</strong> | Rounds:{' '}
                {order.negotiationRoundCount}
              </p>

              {order.route && (
                <p
                  style={{
                    margin: '0.25rem 0',
                    fontSize: '0.88rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <strong>Route:</strong> {order.route.name} ({order.route.distanceKm} km,{' '}
                  {order.route.durationMinutes} min, max flood {order.route.maxFloodDepthCm} cm, max
                  wind {order.route.maxWindSpeedKmh} km/h)
                </p>
              )}

              {order.escalationReason && (
                <div className="alert-box alert-error" role="alert" style={{ marginBottom: 0 }}>
                  <strong>Escalation Reason:</strong> {order.escalationReason}
                </div>
              )}

              <div className="btn-row">
                {order.status === 'AWAITING_APPROVAL' && (
                  <>
                    <button
                      type="button"
                      className="btn-approve"
                      disabled={!authenticated || busyOrderId === order.id}
                      onClick={() => void onApprove(order.id)}
                    >
                      <span aria-hidden="true">✓</span>
                      <span>Approve High-Risk Dispatch</span>
                    </button>
                    <button
                      type="button"
                      className="btn-danger"
                      disabled={!authenticated || busyOrderId === order.id}
                      onClick={() => void onReject(order.id)}
                    >
                      <span aria-hidden="true">✕</span>
                      <span>Reject Order</span>
                    </button>
                  </>
                )}

                {order.status === 'DISPATCHED' && (
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={!authenticated || busyOrderId === order.id}
                    onClick={() => void onAdvanceStatus(order.id, 'IN_TRANSIT')}
                  >
                    Mark In Transit
                  </button>
                )}

                {(order.status === 'DISPATCHED' || order.status === 'IN_TRANSIT') && (
                  <button
                    type="button"
                    className="btn-approve"
                    disabled={!authenticated || busyOrderId === order.id}
                    onClick={() => void onAdvanceStatus(order.id, 'DELIVERED')}
                  >
                    <span aria-hidden="true">📦</span>
                    <span>Mark Delivered</span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="pagination-bar" role="navigation" aria-label="Orders pagination">
        <span className="helper-text" style={{ margin: 0 }}>
          Page {ordersPage.page} of {ordersPage.totalPages}
        </span>
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button
            type="button"
            className="btn-secondary"
            disabled={ordersPage.page <= 1}
            onClick={() => onPageChange(ordersPage.page - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={ordersPage.page >= ordersPage.totalPages}
            onClick={() => onPageChange(ordersPage.page + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </section>
  );
}
