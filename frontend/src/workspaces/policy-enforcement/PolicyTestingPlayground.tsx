import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Play,
  XCircle,
} from 'lucide-react';
import type { AgentIdentity, PolicyEvaluationResult, SecurityPolicy } from '@/types/domain';
import { formatUtcTimestamp } from '@/utils/hash';
import { DecisionBadge, StatusBadge } from '@/components/badges/StatusBadge';
import {
  COMMON_TOOL_PATTERNS,
  PLAYGROUND_PRESETS,
  evaluateDemoPolicyRequest,
  type PlaygroundPreset,
} from './policyConstants';

interface PolicyTestingPlaygroundProps {
  agents: AgentIdentity[];
  policies: SecurityPolicy[];
}

export const PolicyTestingPlayground: React.FC<PolicyTestingPlaygroundProps> = ({
  agents,
  policies,
}) => {
  const [agentId, setAgentId] = useState<string>(agents[0]?.id ?? '');
  const [tool, setTool] = useState<string>('raw_sql_dump');
  const [actionDescription, setActionDescription] = useState<string>(
    'Query restricted database records from customer users table'
  );
  const [riskLevel, setRiskLevel] = useState<'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL'>('HIGH');
  const [samplePayload, setSamplePayload] = useState<string>(
    '{ "query": "SELECT email FROM users LIMIT 10" }'
  );
  const [result, setResult] = useState<PolicyEvaluationResult | null>(null);

  const runEvaluation = (override?: Partial<PlaygroundPreset>) => {
    const targetId = override?.agentId ?? agentId;
    const targetAgent = agents.find((a) => a.id === targetId) ?? agents[0];
    if (!targetAgent) return;

    const evaluated = evaluateDemoPolicyRequest({
      agent: targetAgent,
      tool: override?.tool ?? tool,
      actionDescription: override?.actionDescription ?? actionDescription,
      riskLevel: override?.riskLevel ?? riskLevel,
      samplePayload: override?.samplePayload ?? samplePayload,
      policies,
    });
    setResult(evaluated);
  };

  const applyPreset = (preset: PlaygroundPreset) => {
    setAgentId(preset.agentId);
    setTool(preset.tool);
    setActionDescription(preset.actionDescription);
    setRiskLevel(preset.riskLevel);
    setSamplePayload(preset.samplePayload);
    runEvaluation(preset);
  };

  return (
    <section className="card" aria-label="Policy Testing Playground">
      <div className="card-header">
        <div className="card-title-wrap">
          <div className="card-title">
            <FlaskConical size={17} style={{ color: 'var(--accent-primary)' }} />
            Policy Testing Playground
          </div>
          <div className="card-subtitle">
            Frontend demonstration evaluator against active session policy rules
          </div>
        </div>
        <StatusBadge variant="info">SIMULATOR</StatusBadge>
      </div>

      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
            padding: '9px 11px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--status-warning-bg)',
            border: '1px solid var(--status-warning-border)',
            fontSize: '0.76rem',
            color: 'var(--text-primary)',
          }}
        >
          <AlertTriangle size={15} style={{ color: 'var(--status-warning)', flexShrink: 0, marginTop: 1 }} />
          <span>
            Frontend demonstration evaluator only — does not connect to live backend enforcement or actually block/execute tools.
          </span>
        </div>

        <div>
          <div className="form-label" style={{ marginBottom: 6 }}>
            Quick Presets
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {PLAYGROUND_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => applyPreset(preset)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="pg-agent">Agent</label>
          <select
            id="pg-agent"
            className="select"
            style={{ width: '100%' }}
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.status} · {a.identityStatus})
              </option>
            ))}
          </select>
        </div>

        <div className="form-row-2">
          <div className="form-field">
            <label className="form-label" htmlFor="pg-tool">Requested Tool</label>
            <select
              id="pg-tool"
              className="select"
              style={{ width: '100%' }}
              value={tool}
              onChange={(e) => setTool(e.target.value)}
            >
              {COMMON_TOOL_PATTERNS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="pg-risk">Risk Level</label>
            <select
              id="pg-risk"
              className="select"
              style={{ width: '100%' }}
              value={riskLevel}
              onChange={(e) => setRiskLevel(e.target.value as typeof riskLevel)}
            >
              <option value="LOW">LOW</option>
              <option value="MODERATE">MODERATE</option>
              <option value="HIGH">HIGH</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
          </div>
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="pg-action">Action Description</label>
          <input
            id="pg-action"
            className="input"
            value={actionDescription}
            onChange={(e) => setActionDescription(e.target.value)}
            placeholder="Describe the requested tool operation..."
          />
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="pg-payload">Optional Sample Payload</label>
          <textarea
            id="pg-payload"
            className="textarea mono"
            style={{ minHeight: 68, fontSize: '0.78rem' }}
            value={samplePayload}
            onChange={(e) => setSamplePayload(e.target.value)}
            placeholder='{ "sensitivity": "confidential" }'
          />
        </div>

        <button type="button" className="btn btn-primary" onClick={() => runEvaluation()}>
          <Play size={15} /> Evaluate Demo Request
        </button>

        {result && (
          <div
            style={{
              marginTop: 4,
              padding: 13,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-inset)',
              border: '1px solid var(--border-strong)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                SIMULATED VERDICT
              </span>
              <DecisionBadge decision={result.finalDecision} />
            </div>

            <div className="kv-grid">
              <div className="kv-item">
                <span className="kv-label">Matched Policy</span>
                <span className="kv-value" style={{ fontSize: '0.8rem' }}>
                  {result.matchedPolicyId ? `${result.matchedPolicyId} · ` : ''}
                  {result.matchedPolicyName}
                </span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Priority / Timestamp</span>
                <span className="kv-value mono" style={{ fontSize: '0.74rem' }}>
                  {result.matchedPriority !== null ? `P${result.matchedPriority}` : 'Fallback'} ·{' '}
                  {formatUtcTimestamp(result.evaluatedAt)}
                </span>
              </div>
            </div>

            <div style={{ fontSize: '0.81rem', color: 'var(--text-secondary)' }}>
              <strong style={{ color: 'var(--text-primary)' }}>Explanation:</strong>{' '}
              {result.explanation}
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 4 }}>
                Evaluated Conditions
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {result.evaluatedConditions.map((cond) => (
                  <span key={cond} className="badge badge-neutral">
                    {cond}
                  </span>
                ))}
              </div>
            </div>

            {result.steps.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div className="form-label">Rule Precedence Trace</div>
                {result.steps.map((step) => (
                  <div
                    key={step.policyId}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 7,
                      padding: '6px 8px',
                      borderRadius: 'var(--radius-sm)',
                      background: step.matched ? 'var(--bg-surface-secondary)' : 'transparent',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.75rem',
                    }}
                  >
                    {step.matched ? (
                      <CheckCircle2 size={13} style={{ color: 'var(--accent-primary)', marginTop: 2, flexShrink: 0 }} />
                    ) : (
                      <XCircle size={13} style={{ color: 'var(--text-muted)', marginTop: 2, flexShrink: 0 }} />
                    )}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600 }}>
                        P{step.priority} · {step.policyName} ({step.decision})
                      </div>
                      <div style={{ color: 'var(--text-secondary)' }}>{step.reason}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
