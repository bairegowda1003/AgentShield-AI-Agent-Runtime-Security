import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Play,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { BackendPolicyDecision, SupportedToolAction } from '@/types/backend';
import type { AgentIdentity, PolicyEvaluationResult, SecurityPolicy } from '@/types/domain';
import { policiesApi } from '@/services/api/policiesApi';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { mapBackendDecisionToUi } from '@/services/api/mappers';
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
  onEvaluated?: () => Promise<void>;
}

export const PolicyTestingPlayground: React.FC<PolicyTestingPlaygroundProps> = ({
  agents,
  policies,
  onEvaluated,
}) => {
  const { dataMode, canExecuteGateway, operator } = useAuth();
  const { pushToast } = useToast();

  const [agentId, setAgentId] = useState<string>(agents[0]?.id ?? '');
  const [tool, setTool] = useState<string>(dataMode === 'api' ? 'doc_lookup' : 'raw_sql_dump');
  const [requestedAction, setRequestedAction] = useState<SupportedToolAction>('READ');
  const [requestedResource, setRequestedResource] = useState<string>('docs/public/guide.md');
  const [requestedScope, setRequestedScope] = useState<string>('read:docs');
  const [actionDescription, setActionDescription] = useState<string>(
    'Query restricted database records from customer users table'
  );
  const [riskLevel, setRiskLevel] = useState<'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL'>('HIGH');
  const [samplePayload, setSamplePayload] = useState<string>(
    '{ "query": "SELECT email FROM users LIMIT 10" }'
  );
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [liveVerdict, setLiveVerdict] = useState<BackendPolicyDecision | null>(null);
  const [result, setResult] = useState<PolicyEvaluationResult | null>(null);

  useEffect(() => {
    if (!agentId && agents.length > 0) {
      const preferred =
        agents.find((a) => a.status === 'ACTIVE' && a.identityVerified) ?? agents[0];
      setAgentId(preferred.id);
    }
  }, [agents, agentId]);

  const runLiveBackendEvaluation = async () => {
    setEvalError(null);
    if (!agentId) {
      setEvalError('Select a registered backend agent first.');
      return;
    }
    if (!canExecuteGateway) {
      setEvalError(
        `Role '${operator?.role ?? 'AUDITOR'}' cannot execute policy evaluations (SECURITY_ANALYST+ required).`
      );
      return;
    }

    setEvaluating(true);
    try {
      const res = await policiesApi.operatorEvaluate({
        agentId,
        toolId: tool.trim(),
        requestedAction,
        requestedResource: requestedResource.trim(),
        requestedScope: requestedScope.trim(),
      });
      setLiveVerdict(res);
      pushToast({
        title: `PDP Verdict: ${res.decision}`,
        description: `${res.reasonCode}`,
        tone:
          res.decision === 'ALLOW'
            ? 'success'
            : res.decision === 'REQUIRE_APPROVAL'
              ? 'warning'
              : 'error',
      });
      if (onEvaluated) await onEvaluated();
    } catch (err: unknown) {
      setEvalError(err instanceof Error ? err.message : 'Policy evaluation request failed.');
    } finally {
      setEvaluating(false);
    }
  };

  const runEvaluation = (override?: Partial<PlaygroundPreset>) => {
    if (dataMode === 'api') {
      void runLiveBackendEvaluation();
      return;
    }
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
    <section className="card" aria-label="Policy Evaluation Console">
      <div className="card-header">
        <div className="card-title-wrap">
          <div className="card-title">
            <FlaskConical size={17} style={{ color: 'var(--accent-primary)' }} />
            {dataMode === 'api' ? 'Deterministic Policy Evaluator (Live PDP)' : 'Policy Testing Playground'}
          </div>
          <div className="card-subtitle">
            {dataMode === 'api'
              ? 'Evaluates identity gate, tool grants, and active policies on the FastAPI backend'
              : 'Frontend demonstration evaluator against active session policy rules'}
          </div>
        </div>
        <StatusBadge variant={dataMode === 'api' ? 'cyan' : 'info'}>
          {dataMode === 'api' ? 'LIVE PDP' : 'SIMULATOR'}
        </StatusBadge>
      </div>

      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {dataMode === 'demo' ? (
          <>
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
                Frontend demonstration evaluator only — connect FastAPI backend for authoritative deterministic PDP checks.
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
          </>
        ) : (
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              padding: '9px 11px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-surface-secondary)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.76rem',
              color: 'var(--text-secondary)',
            }}
          >
            <ShieldCheck size={15} style={{ color: 'var(--accent-primary)', flexShrink: 0, marginTop: 1 }} />
            <span>
              Submits to <code className="mono">POST /api/v1/policy/operator-evaluate</code> and records an immutable audit decision.
            </span>
          </div>
        )}

        {evalError && (
          <div
            role="alert"
            style={{
              padding: '8px 10px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--status-critical-bg)',
              border: '1px solid var(--status-critical-border)',
              fontSize: '0.78rem',
            }}
          >
            {evalError}
          </div>
        )}

        <div className="form-field">
          <label className="form-label" htmlFor="pg-agent">Agent</label>
          <select
            id="pg-agent"
            className="select"
            style={{ width: '100%' }}
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
          >
            {agents.length === 0 ? (
              <option value="">No registered agents</option>
            ) : (
              agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.status} · {a.identityStatus})
                </option>
              ))
            )}
          </select>
        </div>

        {dataMode === 'api' ? (
          <>
            <div className="form-row-2">
              <div className="form-field">
                <label className="form-label" htmlFor="pg-tool-api">Tool Name / ID</label>
                <input
                  id="pg-tool-api"
                  className="input mono"
                  value={tool}
                  onChange={(e) => setTool(e.target.value)}
                  placeholder="doc_lookup"
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="pg-act-api">Requested Action</label>
                <select
                  id="pg-act-api"
                  className="select"
                  style={{ width: '100%' }}
                  value={requestedAction}
                  onChange={(e) => setRequestedAction(e.target.value as SupportedToolAction)}
                >
                  {(['READ', 'SEARCH', 'QUERY', 'EXPORT', 'SEND', 'WRITE', 'EXECUTE', 'DELETE'] as const).map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-field">
                <label className="form-label" htmlFor="pg-res-api">Canonical Resource</label>
                <input
                  id="pg-res-api"
                  className="input mono"
                  value={requestedResource}
                  onChange={(e) => setRequestedResource(e.target.value)}
                  placeholder="docs/public/guide.md"
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="pg-scope-api">Requested Scope</label>
                <input
                  id="pg-scope-api"
                  className="input mono"
                  value={requestedScope}
                  onChange={(e) => setRequestedScope(e.target.value)}
                  placeholder="read:docs"
                />
              </div>
            </div>
          </>
        ) : (
          <>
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
          </>
        )}

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => runEvaluation()}
          disabled={evaluating || (dataMode === 'api' && !canExecuteGateway)}
        >
          <Play size={15} />
          {evaluating
            ? 'Evaluating Policy...'
            : dataMode === 'api'
              ? 'Evaluate Live PDP Request'
              : 'Evaluate Demo Request'}
        </button>

        {dataMode === 'api' && liveVerdict && (
          <div
            style={{
              marginTop: 4,
              padding: 13,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-inset)',
              border: '1px solid var(--border-strong)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="mono" style={{ fontSize: '0.75rem', fontWeight: 600 }}>
                {liveVerdict.decisionId} · {liveVerdict.reasonCode}
              </span>
              <DecisionBadge decision={mapBackendDecisionToUi(liveVerdict.decision)} />
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{liveVerdict.reason}</div>
            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Evaluated: {formatUtcTimestamp(liveVerdict.evaluatedAt)}
              {liveVerdict.approvalRequestId ? ` · Approval Created: ${liveVerdict.approvalRequestId}` : ''}
            </div>
          </div>
        )}

        {dataMode === 'demo' && result && (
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
