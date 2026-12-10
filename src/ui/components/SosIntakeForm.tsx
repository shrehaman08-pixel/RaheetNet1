import { useState, type FormEvent } from 'react';
import type { PublicConfigResponse } from '../api';

interface SosIntakeFormProps {
  presets: PublicConfigResponse['demoPresets'];
  submitting: boolean;
  onSubmitSos: (rawText: string, waitingMinutes: number) => Promise<void>;
}

/** Multilingual SOS submission form (English, Hindi, Telugu) with preset scenarios. */
export function SosIntakeForm({ presets, submitting, onSubmitSos }: SosIntakeFormProps) {
  const [rawText, setRawText] = useState(presets[0]?.text ?? '');
  const [waitingMinutes, setWaitingMinutes] = useState(35);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (rawText.trim().length < 5) return;
    await onSubmitSos(rawText, waitingMinutes);
  }

  return (
    <section className="card" aria-labelledby="sos-heading">
      <h2 id="sos-heading" className="card-title">
        1. SOS Intake (English, Hindi, Telugu)
      </h2>
      <p className="helper-text">
        Untrusted SOS messages are structured by Intake (with prompt-injection protection) and
        negotiated live by all 7 agents.
      </p>

      {presets.length > 0 && (
        <div role="group" aria-label="Sample cyclone SOS presets">
          <span className="helper-text" style={{ display: 'block', marginBottom: '0.4rem' }}>
            Quick test scenarios:
          </span>
          <div className="preset-row">
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="preset-btn"
                onClick={() => setRawText(preset.text)}
                title={preset.expectedOutcome}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)}>
        <div style={{ marginBottom: '0.75rem' }}>
          <label htmlFor="sos-textarea">Emergency SOS Message (EN / HI / TE)</label>
          <textarea
            id="sos-textarea"
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            maxLength={1500}
            required
            aria-describedby="sos-char-count"
            placeholder="Describe location, people affected, vulnerable groups, and needed supplies in English, Hindi, or Telugu..."
          />
          <div
            id="sos-char-count"
            className="helper-text"
            style={{ marginTop: '0.25rem', marginBottom: 0 }}
          >
            {rawText.length} / 1500 characters
          </div>
        </div>

        <div style={{ maxWidth: '220px', marginBottom: '0.75rem' }}>
          <label htmlFor="sos-waiting">Waiting Time So Far (minutes)</label>
          <input
            id="sos-waiting"
            type="number"
            min={0}
            max={1440}
            value={waitingMinutes}
            onChange={(e) => setWaitingMinutes(Math.max(0, Number(e.target.value) || 0))}
          />
        </div>

        <button
          type="submit"
          className="btn-primary"
          disabled={submitting || rawText.trim().length < 5}
        >
          {submitting ? 'Negotiating with Agent Swarm...' : 'Submit SOS to Agent Swarm'}
        </button>
      </form>
    </section>
  );
}
