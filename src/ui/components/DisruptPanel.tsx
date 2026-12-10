import { useState, type FormEvent } from 'react';
import type { Vehicle } from '../../types/domain';
import type { PublicConfigResponse } from '../api';

interface DisruptPanelProps {
  authenticated: boolean;
  corridors: PublicConfigResponse['corridors'];
  vehicles: Vehicle[];
  busy: boolean;
  onTriggerDisrupt: (
    type: 'flood_road' | 'vehicle_breakdown',
    targetId: string,
    reason?: string,
  ) => Promise<void>;
  onResetDemo: () => Promise<void>;
}

/** Coordinator-only live disruption panel to flood roads or break down vehicles and watch re-planning. */
export function DisruptPanel({
  authenticated,
  corridors,
  vehicles,
  busy,
  onTriggerDisrupt,
  onResetDemo,
}: DisruptPanelProps) {
  const [disruptType, setDisruptType] = useState<'flood_road' | 'vehicle_breakdown'>('flood_road');
  const [selectedCorridor, setSelectedCorridor] = useState(
    corridors.find((c) => c.id === 'corr-inland-elevated')?.id ?? corridors[0]?.id ?? '',
  );
  const [selectedVehicle, setSelectedVehicle] = useState(vehicles[0]?.id ?? '');
  const [reason, setReason] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const targetId = disruptType === 'flood_road' ? selectedCorridor : selectedVehicle;
    if (!targetId) return;
    await onTriggerDisrupt(disruptType, targetId, reason || undefined);
    setReason('');
  }

  return (
    <section className="card" aria-labelledby="disrupt-heading">
      <div className="card-title">
        <h2 id="disrupt-heading" style={{ margin: 0, fontSize: '1.15rem' }}>
          2. Live &ldquo;Disrupt&rdquo; Simulation
        </h2>
        <span className={authenticated ? 'badge badge-ok' : 'badge badge-warn'}>
          <span aria-hidden="true">{authenticated ? '🔓' : '🔒'}</span>
          <span>{authenticated ? 'Coordinator Unlocked' : 'Sign-In Required'}</span>
        </span>
      </div>

      <p className="helper-text">
        Flood a road corridor or break down an active vehicle. Agents immediately re-plan affected
        deliveries and log every Safety Guardian veto and escalation.
      </p>

      {!authenticated && (
        <div className="alert-box alert-info" role="note">
          Sign in as Coordinator in the header bar above to trigger live disruptions or approve
          high-risk orders.
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)}>
        <div className="form-grid-2">
          <div>
            <label htmlFor="disrupt-type">Disruption Type</label>
            <select
              id="disrupt-type"
              value={disruptType}
              onChange={(e) => setDisruptType(e.target.value as 'flood_road' | 'vehicle_breakdown')}
              disabled={!authenticated || busy}
            >
              <option value="flood_road">Flood Road Corridor</option>
              <option value="vehicle_breakdown">Break Down Vehicle</option>
            </select>
          </div>

          <div>
            {disruptType === 'flood_road' ? (
              <>
                <label htmlFor="disrupt-corridor">Target Road Corridor</label>
                <select
                  id="disrupt-corridor"
                  value={selectedCorridor}
                  onChange={(e) => setSelectedCorridor(e.target.value)}
                  disabled={!authenticated || busy}
                >
                  {corridors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <label htmlFor="disrupt-vehicle">Target Vehicle</label>
                <select
                  id="disrupt-vehicle"
                  value={selectedVehicle || vehicles[0]?.id || ''}
                  onChange={(e) => setSelectedVehicle(e.target.value)}
                  disabled={!authenticated || busy}
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.callSign} ({v.status})
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          <label htmlFor="disrupt-reason">Optional Incident Note</label>
          <input
            id="disrupt-reason"
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
            disabled={!authenticated || busy}
            placeholder="e.g., Embankment breach after cyclone landfall"
          />
        </div>

        <div className="btn-row">
          <button type="submit" className="btn-danger" disabled={!authenticated || busy}>
            <span aria-hidden="true">⚡</span>
            <span>{busy ? 'Re-planning Live...' : 'Disrupt & Re-Plan Live'}</span>
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={!authenticated || busy}
            onClick={() => void onResetDemo()}
          >
            Reset Cyclone Scenario
          </button>
        </div>
      </form>
    </section>
  );
}
