import type { NegotiationLogEntry, PaginatedResult } from '../../types/domain';
import { StatusBadge } from './StatusBadge';

interface NegotiationLogPanelProps {
  logsPage: PaginatedResult<NegotiationLogEntry>;
  onPageChange: (page: number) => void;
}

function getLogItemClass(type: NegotiationLogEntry['entryType']): string {
  switch (type) {
    case 'VETO':
    case 'DISRUPTION':
    case 'HUMAN_REJECTED':
      return 'log-item log-item-veto';
    case 'APPROVED_AUTO':
    case 'HUMAN_APPROVED':
    case 'DELIVERED':
      return 'log-item log-item-approved';
    case 'AWAITING_APPROVAL':
    case 'REPLAN':
      return 'log-item log-item-warn';
    case 'ESCALATED':
      return 'log-item log-item-escalate';
    default:
      return 'log-item';
  }
}

/** Accessible live-updating negotiation log explaining every proposal, veto, and re-plan in plain language. */
export function NegotiationLogPanel({ logsPage, onPageChange }: NegotiationLogPanelProps) {
  return (
    <section id="negotiation-section" className="card" aria-labelledby="negotiation-heading">
      <div className="card-title">
        <h2 id="negotiation-heading" style={{ margin: 0, fontSize: '1.15rem' }}>
          5. Live Multi-Agent Negotiation Log
        </h2>
        <span className="badge badge-info">
          <span aria-hidden="true">💬</span>
          <span>{logsPage.total} Events</span>
        </span>
      </div>

      <p className="helper-text">
        Every agent proposal, deterministic Safety Guardian veto, rule reason, and revised plan is
        narrated below in plain language.
      </p>

      <div aria-live="polite" aria-atomic="false">
        {logsPage.items.length === 0 ? (
          <div className="alert-box alert-info" role="status">
            Negotiation trace is empty. Submit an SOS request to observe the 7-agent swarm in
            action.
          </div>
        ) : (
          <ol className="log-list">
            {logsPage.items.map((entry) => (
              <li key={entry.id} className={getLogItemClass(entry.entryType)}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: '0.4rem',
                    marginBottom: '0.35rem',
                  }}
                >
                  <div>
                    <span className="badge badge-info" style={{ marginRight: '0.4rem' }}>
                      {entry.agent} (Round {entry.round})
                    </span>
                    <strong>{entry.title}</strong>
                  </div>
                  <StatusBadge kind="log" value={entry.entryType} />
                </div>

                <p style={{ margin: '0.25rem 0', fontSize: '0.92rem' }}>
                  {entry.plainLanguageMessage}
                </p>

                {entry.violatedRules && entry.violatedRules.length > 0 && (
                  <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', fontWeight: 700 }}>
                    Triggered Rules: <code>{entry.violatedRules.join(', ')}</code>
                  </p>
                )}

                <div
                  style={{
                    marginTop: '0.25rem',
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {entry.orderId ? `Order ${entry.orderId} · ` : ''}
                  {new Date(entry.createdAt).toLocaleTimeString()}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="pagination-bar" role="navigation" aria-label="Negotiation log pagination">
        <span className="helper-text" style={{ margin: 0 }}>
          Page {logsPage.page} of {logsPage.totalPages}
        </span>
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button
            type="button"
            className="btn-secondary"
            disabled={logsPage.page <= 1}
            onClick={() => onPageChange(logsPage.page - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={logsPage.page >= logsPage.totalPages}
            onClick={() => onPageChange(logsPage.page + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </section>
  );
}
