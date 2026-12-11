import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FlaskConical, Play, PlayCircle } from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import type { VerificationScenario } from '@/types/domain';
import { formatShortTime, formatUtcTimestamp } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import { StatusBadge, TestStatusBadge } from '@/components/badges/StatusBadge';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import { EmptyState } from '@/components/feedback/StateViews';

export const VerificationLabPage: React.FC = () => {
  const {
    scenarios,
    historicalRuns,
    baselines,
    runVerificationScenario,
    runAllVerificationScenarios,
  } = useAppState();
  const { pushToast } = useToast();

  const [selectedScenario, setSelectedScenario] = useState<VerificationScenario | null>(null);
  const [suiteRunning, setSuiteRunning] = useState(false);
  const [showLiveEmptyState, setShowLiveEmptyState] = useState(false);

  const handleRunOne = async (scenario: VerificationScenario) => {
    await runVerificationScenario(scenario.id);
    pushToast({
      title: `${scenario.code} completed`,
      description: `${scenario.title} simulation finished.`,
      tone: 'success',
    });
  };

  const handleRunSuite = async () => {
    if (suiteRunning) return;
    setSuiteRunning(true);
    await runAllVerificationScenarios();
    setSuiteRunning(false);
    pushToast({
      title: 'Verification Suite Complete',
      description: 'All 8 demonstration scenarios executed in-browser.',
      tone: 'success',
    });
  };

  const passCount = scenarios.filter((s) => s.status === 'PASS').length;

  return (
    <div>
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Security Verification Lab</h1>
          <p className="workspace-subtitle">
            Controlled evaluation suite across 8 security test scenarios and baseline comparison framework (Baseline A, Baseline B, AgentShield).
          </p>
        </div>

        <div className="workspace-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowLiveEmptyState((v) => !v)}
          >
            {showLiveEmptyState ? 'Show Illustrative Demo Data' : 'Preview Live Backend Empty State'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleRunSuite()}
            disabled={suiteRunning || showLiveEmptyState}
          >
            <PlayCircle size={16} />
            {suiteRunning ? 'Running Suite...' : 'Run All Scenarios'}
          </button>
        </div>
      </div>

      <DemoBanner
        tag="ILLUSTRATIVE BENCHMARKS"
        message="Experimental metrics and test runs shown here are illustrative frontend demonstrations. Live empirical results will be recorded once backend evaluation harnesses are executed."
      />

      {showLiveEmptyState ? (
        <div className="card">
          <div className="card-body">
            <EmptyState
              title="No Live Backend Experimental Runs Recorded Yet"
              description="FastAPI verification runner and Ollama/LangGraph test harness are not connected in this Frontend UI Foundation milestone. Switch back to Illustrative Demo Data to preview the verification suite and baseline comparison layout."
              action={
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setShowLiveEmptyState(false)}
                >
                  Return to Demonstration View
                </button>
              }
            />
          </div>
        </div>
      ) : (
        <>
          {/* Suite Overview */}
          <div
            className="card"
            style={{ marginBottom: 16, padding: '14px 18px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <FlaskConical size={20} style={{ color: 'var(--accent-primary)' }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>
                  Test Suite Overview: {passCount} / {scenarios.length} Scenarios Passed (Simulated)
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Covers Authorization, Direct/Indirect Prompt Injection, DLP, Privilege Escalation, HITL, AuthN, and Audit Tampering.
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <StatusBadge variant="success">PASS: {passCount}</StatusBadge>
              <StatusBadge variant="warning">
                UNKNOWN: {scenarios.filter((s) => s.status === 'UNKNOWN').length}
              </StatusBadge>
            </div>
          </div>

          {/* 8 Scenarios Grid */}
          <div className="verification-grid">
            {scenarios.map((sc) => (
              <div key={sc.id} className="scenario-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
                      {sc.code}
                    </span>
                    <StatusBadge variant="neutral">{sc.category}</StatusBadge>
                  </div>
                  <TestStatusBadge status={sc.status} />
                </div>

                <div>
                  <h2 style={{ fontSize: '0.96rem', fontWeight: 700 }}>{sc.title}</h2>
                  <p style={{ fontSize: '0.81rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                    {sc.description}
                  </p>
                </div>

                <div
                  style={{
                    fontSize: '0.77rem',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {sc.evidenceSummary}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 'auto' }}>
                  <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    {sc.durationMs !== null ? `${sc.durationMs} ms` : 'Not yet run'}
                    {sc.lastRunAt ? ` · ${formatShortTime(sc.lastRunAt)}` : ''}
                  </span>
                  <div style={{ display: 'flex', gap: 7 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setSelectedScenario(sc)}
                    >
                      Evidence
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={sc.status === 'RUNNING'}
                      onClick={() => void handleRunOne(sc)}
                    >
                      <Play size={13} /> {sc.status === 'RUNNING' ? 'Running...' : 'Run Test'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Comparative Evaluation Section */}
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-header">
              <div className="card-title-wrap">
                <div className="card-title">
                  Comparative Evaluation (Illustrative Target Baseline)
                  <StatusBadge variant="info">DEMO / NOT LIVE DATA</StatusBadge>
                </div>
                <div className="card-subtitle">
                  Baseline A (Unprotected) vs Baseline B (Basic Prompt Filter) vs Proposed System (AgentShield)
                </div>
              </div>
            </div>
            <div className="card-body">
              <div style={{ height: 290, marginBottom: 18 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={baselines}
                    margin={{ top: 10, right: 16, left: -8, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                    <XAxis dataKey="systemName" stroke="var(--text-muted)" fontSize={12} />
                    <YAxis stroke="var(--text-muted)" fontSize={12} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-strong)',
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="attackSuccessRatePct" name="Attack Success Rate (%)" fill="#ef4444" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="detectionRatePct" name="Detection Rate (%)" fill="#35d6d0" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="falsePositiveRatePct" name="False Positive Rate (%)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="unauthorizedActionRatePct" name="Unauthorized Action Rate (%)" fill="#75a9ff" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>System Configuration</th>
                      <th>Attack Success Rate</th>
                      <th>Detection Rate</th>
                      <th>False Positive Rate</th>
                      <th>Unauthorized Action Rate</th>
                      <th>Policy Latency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {baselines.map((row) => (
                      <tr key={row.systemId}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{row.systemName}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                            {row.subtitle}
                          </div>
                        </td>
                        <td className="mono">{row.attackSuccessRatePct}% (demo)</td>
                        <td className="mono">{row.detectionRatePct}% (demo)</td>
                        <td className="mono">{row.falsePositiveRatePct}% (demo)</td>
                        <td className="mono">{row.unauthorizedActionRatePct}% (demo)</td>
                        <td className="mono">{row.policyLatencyMs} ms (demo)</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Historical Test Runs */}
          <div className="card">
            <div className="card-header">
              <div className="card-title-wrap">
                <div className="card-title">Historical Test Runs</div>
                <div className="card-subtitle">Recent simulated runs in this workspace session</div>
              </div>
            </div>
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Run ID</th>
                    <th>Scenario</th>
                    <th>Result</th>
                    <th>Duration</th>
                    <th>Mode</th>
                    <th>Executed At</th>
                  </tr>
                </thead>
                <tbody>
                  {historicalRuns.map((run) => (
                    <tr key={run.id}>
                      <td className="mono">{run.id}</td>
                      <td>
                        <span className="mono" style={{ color: 'var(--accent-primary)' }}>{run.scenarioCode}</span>{' '}
                        · {run.scenarioTitle}
                      </td>
                      <td><TestStatusBadge status={run.status} /></td>
                      <td className="mono">{run.durationMs} ms</td>
                      <td><StatusBadge variant="neutral">{run.mode}</StatusBadge></td>
                      <td className="mono" style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                        {formatUtcTimestamp(run.executedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Scenario Evidence Drawer */}
      <SlideDrawer
        open={selectedScenario !== null}
        onClose={() => setSelectedScenario(null)}
        title={selectedScenario ? `${selectedScenario.code} · ${selectedScenario.title}` : 'Test Evidence'}
        subtitle={selectedScenario?.category}
      >
        {selectedScenario && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <TestStatusBadge status={selectedScenario.status} />
              <StatusBadge variant="info">SIMULATED TEST CASE</StatusBadge>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 4 }}>Expected Enforcement Outcome</div>
              <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                {selectedScenario.expectedOutcome}
              </p>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 4 }}>Simulated Probe Payload</div>
              <pre className="code-block">{selectedScenario.simulatedPayload}</pre>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 4 }}>Observed Demonstration Evidence</div>
              <pre className="code-block">{selectedScenario.evidenceSummary}</pre>
            </div>
          </div>
        )}
      </SlideDrawer>
    </div>
  );
};
