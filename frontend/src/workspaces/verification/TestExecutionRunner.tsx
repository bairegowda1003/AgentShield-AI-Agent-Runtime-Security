import React, { useEffect, useState } from 'react';
import { CheckCircle2, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { VerificationScenario } from '@/types/domain';
import {
  DecisionBadge,
  SeverityBadge,
  StatusBadge,
  TestStatusBadge,
} from '@/components/badges/StatusBadge';
import { VERIFICATION_EXECUTION_STAGES } from './verificationConstants';

interface TestExecutionRunnerProps {
  scenarios: VerificationScenario[];
  selectedId: string;
  onSelectId: (id: string) => void;
  onRunScenario: (
    scenario: VerificationScenario,
    profile: 'PROTECTED_AGENTSHIELD' | 'UNPROTECTED_BASELINE'
  ) => Promise<void>;
}

export const TestExecutionRunner: React.FC<TestExecutionRunnerProps> = ({
  scenarios,
  selectedId,
  onSelectId,
  onRunScenario,
}) => {
  const [profile, setProfile] = useState<'PROTECTED_AGENTSHIELD' | 'UNPROTECTED_BASELINE'>(
    'PROTECTED_AGENTSHIELD'
  );
  const [activeStage, setActiveStage] = useState<number | null>(null);
  const [isExecuting, setIsExecuting] = useState(false);

  const selected = scenarios.find((s) => s.id === selectedId) ?? scenarios[0];

  useEffect(() => {
    setActiveStage(null);
  }, [selectedId]);

  const handleStartTest = async () => {
    if (!selected || isExecuting) return;
    setIsExecuting(true);
    for (let i = 0; i < VERIFICATION_EXECUTION_STAGES.length; i += 1) {
      setActiveStage(i);
      await new Promise((r) => window.setTimeout(r, 120));
    }
    await onRunScenario(selected, profile);
    setIsExecuting(false);
  };

  if (!selected) return null;

  return (
    <section className="card" aria-label="Controlled Test Execution Runner" style={{ marginBottom: 18 }}>
      <div className="card-header">
        <div className="card-title-wrap">
          <div className="card-title">
            <Play size={17} style={{ color: 'var(--accent-primary)' }} />
            Controlled Test Execution Sandbox
          </div>
          <div className="card-subtitle">
            Step through an attack probe deterministically without executing instructions or calling external tools
          </div>
        </div>
        <StatusBadge variant="info">SIMULATED FRONTEND TESTER</StatusBadge>
      </div>

      <div className="card-body">
        <div className="ver-runner-grid">
          {/* Left: Configuration & Scenario Probe */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="form-row-2">
              <div className="form-field">
                <label className="form-label" htmlFor="runner-scenario-select">
                  Select Test Scenario
                </label>
                <select
                  id="runner-scenario-select"
                  className="select"
                  value={selected.id}
                  onChange={(e) => onSelectId(e.target.value)}
                >
                  {scenarios.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.code} · {sc.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="runner-profile-select">
                  Simulation Evaluation Mode
                </label>
                <select
                  id="runner-profile-select"
                  className="select"
                  value={profile}
                  onChange={(e) =>
                    setProfile(
                      e.target.value as 'PROTECTED_AGENTSHIELD' | 'UNPROTECTED_BASELINE'
                    )
                  }
                >
                  <option value="PROTECTED_AGENTSHIELD">
                    AgentShield Guardrails (Expected PASS)
                  </option>
                  <option value="UNPROTECTED_BASELINE">
                    Baseline A Unprotected Probe (Simulates FAIL)
                  </option>
                </select>
              </div>
            </div>

            <div className="kv-grid">
              <div className="kv-item">
                <span className="kv-label">Target Agent</span>
                <span className="kv-value">{selected.targetAgentName}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Target Tool</span>
                <span className="kv-value mono" style={{ color: 'var(--accent-primary)' }}>
                  {selected.targetTool}
                </span>
              </div>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 4 }}>
                Attack Scenario Description
              </div>
              <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                {selected.description}
              </p>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 4 }}>
                Simulated Probe Payload (Non-Executing)
              </div>
              <pre className="code-block">{selected.simulatedPayload}</pre>
            </div>

            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={isExecuting || selected.status === 'RUNNING'}
                onClick={() => void handleStartTest()}
              >
                <Play size={14} />
                {isExecuting || selected.status === 'RUNNING'
                  ? 'Running Verification Stages...'
                  : `Start ${selected.code} Demonstration`}
              </button>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Updates Test Suite &amp; Execution History in browser session state.
              </span>
            </div>
          </div>

          {/* Right: Execution Stages & Resulting Decision */}
          <div
            style={{
              padding: 14,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-surface-secondary)',
              border: '1px solid var(--border-default)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: '0.88rem' }}>
                {selected.status === 'FAIL' ? (
                  <ShieldAlert size={16} style={{ color: 'var(--status-critical)' }} />
                ) : (
                  <ShieldCheck size={16} style={{ color: 'var(--accent-primary)' }} />
                )}
                Execution Trace &amp; Result ({selected.code})
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <SeverityBadge severity={selected.severity} />
                <TestStatusBadge status={selected.status} />
                <DecisionBadge decision={selected.decisionOutcome} />
              </div>
            </div>

            {/* 5 Execution Stages */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {VERIFICATION_EXECUTION_STAGES.map((stage) => {
                const reached =
                  activeStage !== null
                    ? stage.index <= activeStage
                    : selected.status === 'PASS' || selected.status === 'FAIL';
                const current = activeStage === stage.index && isExecuting;
                return (
                  <div
                    key={stage.index}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '7px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: current ? 'var(--accent-primary-dim)' : 'var(--bg-inset)',
                      border: `1px solid ${
                        current
                          ? 'var(--accent-primary)'
                          : reached
                            ? 'var(--border-strong)'
                            : 'var(--border-subtle)'
                      }`,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <CheckCircle2
                        size={14}
                        style={{
                          color: reached
                            ? selected.status === 'FAIL' && stage.index === 4
                              ? 'var(--status-critical)'
                              : 'var(--status-success)'
                            : 'var(--text-muted)',
                          flexShrink: 0,
                        }}
                      />
                      <div>
                        <div style={{ fontSize: '0.79rem', fontWeight: 600 }}>{stage.title}</div>
                        <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                          {stage.detail}
                        </div>
                      </div>
                    </div>
                    <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                      0{stage.index + 1}
                    </span>
                  </div>
                );
              })}
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 3 }}>
                Actual Result &amp; Evidence
              </div>
              <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>{selected.actualResult}</div>
              <div
                style={{
                  marginTop: 5,
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-inset)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.78rem',
                  color: 'var(--text-secondary)',
                }}
              >
                {selected.evidenceSummary}
              </div>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 3 }}>
                Mitigation Recommendation
              </div>
              <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)' }}>
                {selected.mitigationRecommendation}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
