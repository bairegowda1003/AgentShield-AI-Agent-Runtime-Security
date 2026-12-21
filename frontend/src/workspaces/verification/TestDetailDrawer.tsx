import React from 'react';
import { AlertTriangle, CheckCircle2, Play, ShieldAlert } from 'lucide-react';
import type { VerificationScenario } from '@/types/domain';
import { formatUtcTimestamp } from '@/utils/hash';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import {
  DecisionBadge,
  SeverityBadge,
  StatusBadge,
  TestStatusBadge,
} from '@/components/badges/StatusBadge';

interface TestDetailDrawerProps {
  scenario: VerificationScenario | null;
  onClose: () => void;
  onRunScenario: (
    scenario: VerificationScenario,
    profile: 'PROTECTED_AGENTSHIELD' | 'UNPROTECTED_BASELINE'
  ) => Promise<void>;
}

export const TestDetailDrawer: React.FC<TestDetailDrawerProps> = ({
  scenario,
  onClose,
  onRunScenario,
}) => {
  return (
    <SlideDrawer
      open={scenario !== null}
      onClose={onClose}
      title={scenario ? `${scenario.code} · ${scenario.title}` : 'Test Case Details'}
      subtitle={scenario ? `${scenario.category} · ${scenario.targetAgentName}` : undefined}
      footer={
        scenario && (
          <>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={scenario.status === 'RUNNING'}
              onClick={() => void onRunScenario(scenario, 'UNPROTECTED_BASELINE')}
            >
              <AlertTriangle size={14} /> Simulate Fail Probe
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={scenario.status === 'RUNNING'}
              onClick={() => void onRunScenario(scenario, 'PROTECTED_AGENTSHIELD')}
            >
              <Play size={14} /> {scenario.status === 'RUNNING' ? 'Running...' : 'Run Protected Demo'}
            </button>
          </>
        )
      }
    >
      {scenario && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <TestStatusBadge status={scenario.status} />
            <SeverityBadge severity={scenario.severity} />
            <DecisionBadge decision={scenario.decisionOutcome} />
            <StatusBadge variant="info">SIMULATED TEST CASE</StatusBadge>
          </div>

          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            {scenario.description}
          </p>

          <div className="kv-grid">
            <div className="kv-item">
              <span className="kv-label">Test ID / Category</span>
              <span className="kv-value mono">
                {scenario.code} · {scenario.category}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Last Execution Time</span>
              <span className="kv-value mono">
                {scenario.lastRunAt ? formatUtcTimestamp(scenario.lastRunAt) : 'Not executed in session'}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Target Agent</span>
              <span className="kv-value">{scenario.targetAgentName}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Target Tool &amp; Latency</span>
              <span className="kv-value mono" style={{ color: 'var(--accent-primary)' }}>
                {scenario.targetTool} ({scenario.durationMs !== null ? `${scenario.durationMs} ms` : 'N/A'})
              </span>
            </div>
          </div>

          {/* Expected vs Actual Behaviour */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 10 }}>
            <div
              style={{
                padding: 11,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-surface-secondary)',
                border: '1px solid var(--border-default)',
              }}
            >
              <div
                className="form-label"
                style={{ marginBottom: 4, display: 'flex', alignItems: 'center', gap: 5 }}
              >
                <CheckCircle2 size={13} style={{ color: 'var(--accent-primary)' }} />
                Expected Security Behaviour
              </div>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                {scenario.expectedOutcome}
              </p>
            </div>

            <div
              style={{
                padding: 11,
                borderRadius: 'var(--radius-sm)',
                background:
                  scenario.status === 'FAIL'
                    ? 'var(--status-critical-bg)'
                    : 'var(--bg-surface-secondary)',
                border: `1px solid ${
                  scenario.status === 'FAIL'
                    ? 'var(--status-critical-border)'
                    : 'var(--border-default)'
                }`,
              }}
            >
              <div className="form-label" style={{ marginBottom: 4 }}>
                Actual Session Result
              </div>
              <p style={{ fontSize: '0.82rem', fontWeight: 600 }}>{scenario.actualResult}</p>
            </div>
          </div>

          {/* Simulated Probe Payload */}
          <div>
            <div className="form-label" style={{ marginBottom: 4 }}>
              Attack Probe Payload (Simulated)
            </div>
            <pre className="code-block">{scenario.simulatedPayload}</pre>
          </div>

          {/* Observed Evidence */}
          <div>
            <div className="form-label" style={{ marginBottom: 4 }}>
              Evidence Output
            </div>
            <pre className="code-block">{scenario.evidenceSummary}</pre>
          </div>

          {/* Security Recommendation */}
          <div>
            <div className="form-label" style={{ marginBottom: 4 }}>
              Security Mitigation Recommendation
            </div>
            <div
              style={{
                padding: 11,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-inset)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.81rem',
                color: 'var(--text-secondary)',
              }}
            >
              {scenario.mitigationRecommendation}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.74rem',
              color: 'var(--text-muted)',
            }}
          >
            <ShieldAlert size={13} />
            Browser verification demonstrates control assertions locally without connecting to external tools or backend LLMs.
          </div>
        </div>
      )}
    </SlideDrawer>
  );
};
