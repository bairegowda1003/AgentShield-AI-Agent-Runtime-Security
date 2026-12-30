import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Play,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import type {
  BackendGatewayExecuteResponse,
  BackendRegisteredTool,
  SupportedToolAction,
} from '@/types/backend';
import type { AgentIdentity } from '@/types/domain';
import { gatewayApi } from '@/services/api/gatewayApi';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { StatusBadge, SeverityBadge } from '@/components/badges/StatusBadge';
import { formatUtcTimestamp } from '@/utils/hash';

interface RuntimeGatewayConsoleProps {
  agents: AgentIdentity[];
  registeredTools: BackendRegisteredTool[];
  onExecuted: () => Promise<void>;
}

const DEFAULT_TOOL_INPUTS: Record<string, Record<string, unknown>> = {
  doc_lookup: { query: 'policy', maxResults: 2 },
  security_status: { component: 'gateway' },
  sample_report: { reportType: 'governance-summary', includeMetrics: true },
  sim_notify: { channel: 'secops-alerts', message: 'Runtime gateway test alert' },
};

const DEFAULT_TOOL_RESOURCES: Record<string, string> = {
  doc_lookup: 'docs/public/guide.md',
  security_status: 'telemetry/gateway',
  sample_report: 'reports/public/summary.json',
  sim_notify: 'alerts/secops',
};

export const RuntimeGatewayConsole: React.FC<RuntimeGatewayConsoleProps> = ({
  agents,
  registeredTools,
  onExecuted,
}) => {
  const { dataMode, canExecuteGateway, operator } = useAuth();
  const { pushToast } = useToast();

  const [agentId, setAgentId] = useState<string>('');
  const [toolName, setToolName] = useState<string>('');
  const [requestedAction, setRequestedAction] = useState<SupportedToolAction>('READ');
  const [requestedResource, setRequestedResource] = useState<string>('docs/public/guide.md');
  const [requestedScope, setRequestedScope] = useState<string>('read:docs');
  const [approvalRequestId, setApprovalRequestId] = useState<string>('');
  const [toolInputJson, setToolInputJson] = useState<string>(
    JSON.stringify({ query: 'policy', maxResults: 2 }, null, 2)
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<BackendGatewayExecuteResponse | null>(null);

  useEffect(() => {
    if (!agentId && agents.length > 0) {
      const preferred =
        agents.find((a) => a.status === 'ACTIVE' && a.identityVerified) ?? agents[0];
      setAgentId(preferred.id);
    }
  }, [agents, agentId]);

  useEffect(() => {
    if (!toolName && registeredTools.length > 0) {
      const first = registeredTools.find((t) => t.isActive) ?? registeredTools[0];
      setToolName(first.toolName);
      setRequestedAction(first.supportedActions[0] ?? 'READ');
      setRequestedScope(first.requiredScope);
      setRequestedResource(DEFAULT_TOOL_RESOURCES[first.toolName] ?? 'docs/public/guide.md');
      setToolInputJson(
        JSON.stringify(DEFAULT_TOOL_INPUTS[first.toolName] ?? { query: 'policy' }, null, 2)
      );
    }
  }, [registeredTools, toolName]);

  const selectedTool = useMemo(
    () => registeredTools.find((t) => t.toolName === toolName) ?? null,
    [registeredTools, toolName]
  );

  const handleSelectTool = (nextToolName: string) => {
    setToolName(nextToolName);
    const tool = registeredTools.find((t) => t.toolName === nextToolName);
    if (!tool) return;
    setRequestedAction(tool.supportedActions[0] ?? 'READ');
    setRequestedScope(tool.requiredScope);
    setRequestedResource(DEFAULT_TOOL_RESOURCES[tool.toolName] ?? 'docs/public/item');
    setToolInputJson(
      JSON.stringify(DEFAULT_TOOL_INPUTS[tool.toolName] ?? {}, null, 2)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (dataMode === 'demo') {
      setErrorMsg('Switch VITE_DATA_MODE=api with the FastAPI backend running to execute live gateway requests.');
      return;
    }
    if (!canExecuteGateway) {
      setErrorMsg(
        `Role '${operator?.role ?? 'AUDITOR'}' is read-only. SUPER_ADMIN, SECURITY_ADMIN, or SECURITY_ANALYST is required.`
      );
      return;
    }
    if (!agentId || !toolName) {
      setErrorMsg('Select both a registered agent and a controlled tool before submitting.');
      return;
    }

    let parsedInput: Record<string, unknown>;
    try {
      const parsed = JSON.parse(toolInputJson);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setErrorMsg('Tool Input must be a valid JSON object.');
        return;
      }
      parsedInput = parsed as Record<string, unknown>;
    } catch {
      setErrorMsg('Tool Input contains invalid JSON syntax.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await gatewayApi.operatorExecuteGateway({
        agentId,
        toolName,
        requestedAction,
        requestedResource: requestedResource.trim(),
        requestedScope: requestedScope.trim(),
        ...(approvalRequestId.trim() ? { approvalRequestId: approvalRequestId.trim() } : {}),
        toolInput: parsedInput,
      });
      setLastResult(res);
      pushToast({
        title: `Gateway Outcome: ${res.outcome}`,
        description: `${res.toolName} · ${res.reasonCode}`,
        tone:
          res.outcome === 'ALLOWED'
            ? 'success'
            : res.outcome === 'REQUIRE_APPROVAL'
              ? 'warning'
              : 'error',
      });
      await onExecuted();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Runtime Gateway execution failed.';
      setErrorMsg(msg);
      pushToast({
        title: 'Gateway Request Error',
        description: msg,
        tone: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const outcomeVariant =
    lastResult?.outcome === 'ALLOWED'
      ? 'success'
      : lastResult?.outcome === 'REQUIRE_APPROVAL'
        ? 'warning'
        : 'critical';

  return (
    <section className="card" aria-label="Runtime Security Gateway Console">
      <div className="card-header">
        <div className="card-title-wrap">
          <div className="card-title">
            <Terminal size={17} style={{ color: 'var(--accent-primary)' }} />
            Runtime Security Gateway Console
          </div>
          <div className="card-subtitle">
            Submit controlled agent tool requests through server-authenticated FastAPI gateway enforcement (no PEP secrets in browser)
          </div>
        </div>
        <StatusBadge variant={dataMode === 'api' ? 'cyan' : 'warning'} dot>
          {dataMode === 'api' ? 'LIVE OPERATOR PROXY' : 'OFFLINE DEMO'}
        </StatusBadge>
      </div>

      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {!canExecuteGateway && dataMode === 'api' && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 12px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--status-warning-bg)',
              border: '1px solid var(--status-warning-border)',
              fontSize: '0.8rem',
            }}
          >
            <AlertTriangle size={15} style={{ color: 'var(--status-warning)', flexShrink: 0 }} />
            <span>
              Your role (<code className="mono">{operator?.role}</code>) has read-only access. Execution requests require{' '}
              <code className="mono">SECURITY_ANALYST</code>, <code className="mono">SECURITY_ADMIN</code>, or{' '}
              <code className="mono">SUPER_ADMIN</code>.
            </span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 12px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--status-critical-bg)',
              border: '1px solid var(--status-critical-border)',
              fontSize: '0.8rem',
            }}
          >
            <ShieldBan size={15} style={{ color: 'var(--status-critical)', flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="grid-cols-3" style={{ gap: 12 }}>
            <div className="form-field">
              <label className="form-label" htmlFor="gw-agent">Target Agent</label>
              <select
                id="gw-agent"
                className="select"
                value={agentId}
                onChange={(e) => setAgentId(e.target.value)}
              >
                {agents.length === 0 ? (
                  <option value="">No registered agents in backend</option>
                ) : (
                  agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.status} · {a.identityStatus})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="gw-tool">Registered Tool (Allowlisted)</label>
              <select
                id="gw-tool"
                className="select"
                value={toolName}
                onChange={(e) => handleSelectTool(e.target.value)}
              >
                {registeredTools.length === 0 ? (
                  <option value="">No registered runtime tools</option>
                ) : (
                  registeredTools.map((t) => (
                    <option key={t.id} value={t.toolName}>
                      {t.toolName} {!t.isActive ? '(DISABLED)' : ''} · {t.category}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="gw-action">Requested Action</label>
              <select
                id="gw-action"
                className="select"
                value={requestedAction}
                onChange={(e) => setRequestedAction(e.target.value as SupportedToolAction)}
              >
                {(selectedTool?.supportedActions ?? ['READ']).map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid-cols-3" style={{ gap: 12 }}>
            <div className="form-field">
              <label className="form-label" htmlFor="gw-resource">Canonical Resource</label>
              <input
                id="gw-resource"
                className="input mono"
                value={requestedResource}
                onChange={(e) => setRequestedResource(e.target.value)}
                placeholder="docs/public/guide.md"
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="gw-scope">Requested Scope</label>
              <input
                id="gw-scope"
                className="input mono"
                value={requestedScope}
                onChange={(e) => setRequestedScope(e.target.value)}
                placeholder="read:docs"
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="gw-approval">
                Approval Request ID (Optional)
              </label>
              <input
                id="gw-approval"
                className="input mono"
                value={approvalRequestId}
                onChange={(e) => setApprovalRequestId(e.target.value)}
                placeholder="apr_..."
              />
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="gw-input">
              Validated Tool Input JSON {selectedTool?.isDemo ? '(Controlled Demo Handler)' : ''}
            </label>
            <textarea
              id="gw-input"
              className="textarea mono"
              rows={4}
              value={toolInputJson}
              onChange={(e) => setToolInputJson(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              {selectedTool
                ? `Schema handler: ${selectedTool.handlerKey} (${selectedTool.executionModeLabel})`
                : 'Select a registered tool to inspect schema metadata.'}
            </span>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !canExecuteGateway || agents.length === 0 || registeredTools.length === 0}
            >
              <Play size={15} />
              {submitting ? 'Enforcing Gateway Pipeline...' : 'Execute Through Runtime Gateway'}
            </button>
          </div>
        </form>

        {lastResult && (
          <div
            style={{
              marginTop: 6,
              padding: 14,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-surface-secondary)',
              border: '1px solid var(--border-default)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {lastResult.outcome === 'ALLOWED' ? (
                  <CheckCircle2 size={17} style={{ color: 'var(--status-success)' }} />
                ) : (
                  <ShieldAlert size={17} style={{ color: 'var(--status-warning)' }} />
                )}
                <strong style={{ fontSize: '0.92rem' }}>
                  Gateway Result: {lastResult.reasonCode}
                </strong>
                <StatusBadge variant={outcomeVariant}>{lastResult.outcome}</StatusBadge>
              </div>
              <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                req={lastResult.requestId} · event={lastResult.gatewayEventId} · {formatUtcTimestamp(lastResult.evaluatedAt)}
              </span>
            </div>

            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              {lastResult.reason}
            </p>

            <div className="grid-cols-4" style={{ gap: 8, fontSize: '0.77rem' }}>
              <div>
                <span className="text-muted">Policy Decision: </span>
                <span className="mono">{lastResult.policyDecisionId || 'Pre-PDP Gate'}</span>
              </div>
              <div>
                <span className="text-muted">Execution: </span>
                <span className="mono">
                  {lastResult.executionStatus}
                  {lastResult.executionDurationMs != null ? ` (${lastResult.executionDurationMs}ms)` : ''}
                </span>
              </div>
              <div>
                <span className="text-muted">DLP Action: </span>
                <span className="mono">{lastResult.dlpAction}</span>
              </div>
              <div>
                <span className="text-muted">Approval: </span>
                {lastResult.approvalRequestId ? (
                  <Link to="/governance" className="mono" style={{ color: 'var(--accent-primary)' }}>
                    {lastResult.approvalRequestId}
                  </Link>
                ) : (
                  <span className="mono">None</span>
                )}
              </div>
            </div>

            {lastResult.threatFindings.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 600 }}>Threat Findings</div>
                {lastResult.threatFindings.map((tf, idx) => (
                  <div
                    key={`${tf.ruleId}-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '6px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.77rem',
                    }}
                  >
                    <span>
                      <strong className="mono">{tf.ruleId}</strong> ({tf.detectionSource}): {tf.explanation}
                    </span>
                    <SeverityBadge severity={tf.severity} />
                  </div>
                ))}
              </div>
            )}

            {lastResult.dlpFindings.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 600 }}>DLP Findings</div>
                {lastResult.dlpFindings.map((df, idx) => (
                  <div
                    key={`${df.ruleId}-${idx}`}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.77rem',
                    }}
                  >
                    <strong className="mono">{df.category}</strong> ({df.location} · {df.action}) — masked:{' '}
                    <code className="mono">{df.maskedPreview}</code>
                  </div>
                ))}
              </div>
            )}

            {lastResult.executionStatus === 'SUCCESS' && lastResult.toolOutput && (
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, marginBottom: 4 }}>
                  Sanitized Tool Output {lastResult.isDemoTool ? '(Controlled Demo Handler)' : ''}
                </div>
                <pre
                  className="mono"
                  style={{
                    margin: 0,
                    padding: 10,
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-inset)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '0.74rem',
                    overflowX: 'auto',
                  }}
                >
                  {JSON.stringify(lastResult.toolOutput, null, 2)}
                </pre>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              <ShieldCheck size={13} />
              <span>{lastResult.dlpLimitationNote}</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
