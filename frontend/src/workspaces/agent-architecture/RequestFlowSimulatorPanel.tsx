import React from 'react';
import { CheckCircle2, Play, ShieldAlert, Square } from 'lucide-react';
import { DecisionBadge, StatusBadge } from '@/components/badges/StatusBadge';
import { FLOW_SCENARIOS, type FlowSimulationScenario } from './architectureConstants';

interface RequestFlowSimulatorPanelProps {
  selectedScenarioId: string;
  onSelectScenario: (scenarioId: string) => void;
  isRunning: boolean;
  activeStepIndex: number | null;
  onRunScenario: () => void;
  onStopReset: () => void;
  onJumpToStep: (stepIndex: number, nodeId: string) => void;
}

export const RequestFlowSimulatorPanel: React.FC<RequestFlowSimulatorPanelProps> = ({
  selectedScenarioId,
  onSelectScenario,
  isRunning,
  activeStepIndex,
  onRunScenario,
  onStopReset,
  onJumpToStep,
}) => {
  const scenario: FlowSimulationScenario =
    FLOW_SCENARIOS.find((s) => s.id === selectedScenarioId) ?? FLOW_SCENARIOS[0];

  const isCompleted =
    activeStepIndex !== null && activeStepIndex >= scenario.steps.length - 1 && !isRunning;

  return (
    <section className="card" aria-label="Request Flow Simulator" style={{ marginBottom: 16 }}>
      <div className="card-header">
        <div className="card-title-wrap">
          <div className="card-title">
            <Play size={16} style={{ color: 'var(--accent-primary)' }} />
            Controlled Request Flow Simulator
          </div>
          <div className="card-subtitle">
            Step through how AgentShield mediates requests across components (deterministic frontend demonstration)
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <StatusBadge variant="info">DETERMINISTIC DEMO</StatusBadge>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onRunScenario}
            disabled={isRunning}
          >
            <Play size={14} /> {isRunning ? 'Simulating...' : 'Run Scenario'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onStopReset}
            disabled={!isRunning && activeStepIndex === null}
          >
            <Square size={13} /> Stop / Reset
          </button>
        </div>
      </div>

      <div className="card-body">
        {/* Scenario Picker */}
        <div className="flow-scenario-grid" role="group" aria-label="Select flow scenario">
          {FLOW_SCENARIOS.map((sc) => {
            const active = sc.id === scenario.id;
            return (
              <button
                key={sc.id}
                type="button"
                className={`category-card ${active ? 'active' : ''}`}
                onClick={() => onSelectScenario(sc.id)}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.82rem' }}>{sc.name}</div>
                  <div
                    className="mono"
                    style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: 2 }}
                  >
                    {sc.requestedTool}
                  </div>
                </div>
                <DecisionBadge decision={sc.finalDecision} />
              </button>
            );
          })}
        </div>

        {/* Scenario Summary + Final Result Banner */}
        <div className="topology-detail-bar" style={{ marginTop: 12, marginBottom: 12 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>{scenario.summary}</div>
            <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: 2 }}>
              Agent: {scenario.agentName} · Tool: {scenario.requestedTool}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {isCompleted ? (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.78rem',
                  color: 'var(--text-secondary)',
                }}
              >
                {scenario.finalDecision === 'ALLOW' ? (
                  <CheckCircle2 size={14} style={{ color: 'var(--status-success)' }} />
                ) : (
                  <ShieldAlert size={14} style={{ color: 'var(--status-warning)' }} />
                )}
                Final Outcome:
              </span>
            ) : (
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Expected Decision:
              </span>
            )}
            <DecisionBadge decision={scenario.finalDecision} />
          </div>
        </div>

        {/* Step Trace */}
        <div className="flow-steps-grid">
          {scenario.steps.map((step, idx) => {
            const isCurrent = activeStepIndex === idx;
            const isVisited = activeStepIndex !== null && idx <= activeStepIndex;
            const toneVariant =
              step.stepOutcome === 'BLOCKED'
                ? 'critical'
                : step.stepOutcome === 'HELD'
                  ? 'warning'
                  : step.stepOutcome === 'PASSED'
                    ? 'success'
                    : 'cyan';

            return (
              <button
                key={`${scenario.id}-${step.nodeId}-${idx}`}
                type="button"
                onClick={() => onJumpToStep(idx, step.nodeId)}
                className={`flow-step-card ${isCurrent ? 'current' : ''} ${
                  isVisited ? 'visited' : ''
                }`}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    width: '100%',
                  }}
                >
                  <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--accent-primary)' }}>
                    Step {idx + 1}
                  </span>
                  <StatusBadge variant={toneVariant}>{step.stepOutcome}</StatusBadge>
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.81rem', marginTop: 4 }}>
                  {step.title}
                </div>
                <div
                  style={{
                    fontSize: '0.74rem',
                    color: 'var(--text-secondary)',
                    marginTop: 3,
                    lineHeight: 1.4,
                  }}
                >
                  {step.explanation}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
