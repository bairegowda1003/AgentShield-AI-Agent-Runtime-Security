import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Edit3, History, Link2, Power, ScrollText, Trash2 } from 'lucide-react';
import type { AgentIdentity, PolicyHistoryEntry, SecurityEvent, SecurityPolicy } from '@/types/domain';
import type { BackendPolicyAssignment, BackendPolicyDecision } from '@/types/backend';
import { policiesApi } from '@/services/api/policiesApi';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { formatShortTime, formatUtcTimestamp } from '@/utils/hash';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import { DecisionBadge, SeverityBadge, StatusBadge } from '@/components/badges/StatusBadge';
import { POLICY_CATEGORY_LABELS } from './policyConstants';
import { mapBackendDecisionToUi } from '@/services/api/mappers';

interface PolicyDetailDrawerProps {
  policy: SecurityPolicy | null;
  agents: AgentIdentity[];
  backendDecisions: BackendPolicyDecision[];
  events: SecurityEvent[];
  policyHistory: PolicyHistoryEntry[];
  onClose: () => void;
  onEdit: (policy: SecurityPolicy) => void;
  onDuplicate: (policy: SecurityPolicy) => void;
  onToggleEnabled: (policy: SecurityPolicy) => void;
  onRequestDelete: (policy: SecurityPolicy) => void;
  onRefreshRequested?: () => Promise<void>;
}

export const PolicyDetailDrawer: React.FC<PolicyDetailDrawerProps> = ({
  policy,
  agents,
  backendDecisions,
  events,
  policyHistory,
  onClose,
  onEdit,
  onDuplicate,
  onToggleEnabled,
  onRequestDelete,
  onRefreshRequested,
}) => {
  const { dataMode, canAdminister } = useAuth();
  const { pushToast } = useToast();

  const [assignments, setAssignments] = useState<BackendPolicyAssignment[]>([]);
  const [selectedAssignAgentId, setSelectedAssignAgentId] = useState<string>('');
  const [assigning, setAssigning] = useState(false);

  const loadAssignments = useCallback(async () => {
    if (dataMode !== 'api' || !policy) {
      setAssignments([]);
      return;
    }
    try {
      const list = await policiesApi.listAssignments(policy.id);
      setAssignments(list);
    } catch {
      setAssignments([]);
    }
  }, [dataMode, policy]);

  useEffect(() => {
    void loadAssignments();
    if (agents.length > 0 && !selectedAssignAgentId) {
      setSelectedAssignAgentId(agents[0].id);
    }
  }, [loadAssignments, agents, selectedAssignAgentId]);

  const handleAssignAgent = async () => {
    if (!policy || !selectedAssignAgentId) return;
    setAssigning(true);
    try {
      await policiesApi.assignPolicy(policy.id, selectedAssignAgentId);
      pushToast({
        title: 'Policy Assigned',
        description: `Assigned ${policy.name} to agent ${selectedAssignAgentId}.`,
        tone: 'success',
      });
      await loadAssignments();
      if (onRefreshRequested) await onRefreshRequested();
    } catch (err: unknown) {
      pushToast({
        title: 'Assignment Failed',
        description: err instanceof Error ? err.message : 'Unable to assign policy.',
        tone: 'error',
      });
    } finally {
      setAssigning(false);
    }
  };

  const matchedEvents = policy
    ? events.filter((e) => e.policyMatched === policy.id).slice(0, 5)
    : [];
  const versionHistory = policy
    ? policyHistory.filter((h) => h.policyId === policy.id).slice(0, 5)
    : [];

  return (
    <SlideDrawer
      open={policy !== null}
      onClose={onClose}
      title={policy ? policy.name : 'Policy Details'}
      subtitle={policy ? `${policy.id} · v${policy.version}` : undefined}
      footer={
        policy &&
        (dataMode === 'demo' || canAdminister) && (
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onEdit(policy)}
            >
              <Edit3 size={14} /> Edit
            </button>
            {dataMode === 'demo' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onDuplicate(policy)}
              >
                <Copy size={14} /> Duplicate
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onToggleEnabled(policy)}
            >
              <Power size={14} /> {policy.enabled ? 'Disable' : 'Enable'}
            </button>
            {dataMode === 'demo' && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => onRequestDelete(policy)}
              >
                <Trash2 size={14} /> Delete
              </button>
            )}
          </>
        )
      }
    >
      {policy && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <DecisionBadge decision={policy.decision} />
            <StatusBadge variant={policy.enabled ? 'success' : 'neutral'}>
              {policy.enabled ? 'ACTIVE' : 'INACTIVE'}
            </StatusBadge>
            <StatusBadge variant="cyan">Priority {policy.priority}</StatusBadge>
            <StatusBadge variant="info">v{policy.version}</StatusBadge>
          </div>

          <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>{policy.description}</p>

          <div className="kv-grid">
            <div className="kv-item">
              <span className="kv-label">Policy ID</span>
              <span className="kv-value mono">{policy.id}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Category</span>
              <span className="kv-value">{POLICY_CATEGORY_LABELS[policy.category]}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Target Agents</span>
              <span className="kv-value mono" style={{ color: 'var(--accent-primary)' }}>
                {policy.targetAgents}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Target Tools</span>
              <span className="kv-value mono" style={{ color: 'var(--accent-secondary)' }}>
                {policy.toolPattern}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Source</span>
              <span className="kv-value">{policy.author}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Last Updated</span>
              <span className="kv-value mono">{formatUtcTimestamp(policy.updatedAt)}</span>
            </div>
          </div>

          <div>
            <div className="form-label" style={{ marginBottom: 6 }}>
              Rule Summary
            </div>
            <pre className="code-block">{policy.conditionExpression}</pre>
          </div>

          <div>
            <div className="form-label" style={{ marginBottom: 4 }}>
              Security Rationale
            </div>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>{policy.rationale}</p>
          </div>

          {dataMode === 'api' && (
            <div>
              <div
                className="form-label"
                style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
              >
                <Link2 size={14} /> Assigned Agents ({assignments.length})
              </div>
              {canAdminister && agents.length > 0 && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <select
                    className="select"
                    style={{ flex: 1 }}
                    value={selectedAssignAgentId}
                    onChange={(e) => setSelectedAssignAgentId(e.target.value)}
                    aria-label="Select agent to assign policy"
                  >
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.slug})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={assigning}
                    onClick={() => void handleAssignAgent()}
                  >
                    {assigning ? 'Assigning...' : 'Assign'}
                  </button>
                </div>
              )}
              {assignments.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  No explicit agent assignments bound to this policy yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {assignments.map((asgn) => {
                    const ag = agents.find((a) => a.id === asgn.agentId);
                    return (
                      <div
                        key={asgn.id}
                        style={{
                          padding: '7px 10px',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-surface-secondary)',
                          border: '1px solid var(--border-subtle)',
                          fontSize: '0.78rem',
                          display: 'flex',
                          justifyContent: 'space-between',
                        }}
                      >
                        <span>
                          {ag ? `${ag.name} (${ag.slug})` : asgn.agentId}
                        </span>
                        <StatusBadge variant="success">{asgn.assignmentStatus}</StatusBadge>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div>
            <div
              className="form-label"
              style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
            >
              <ScrollText size={14} /> {dataMode === 'api' ? 'Recent Policy Decisions' : 'Simulated Decision History'}
            </div>
            {dataMode === 'api' ? (
              backendDecisions.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  No deterministic policy decisions recorded yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {backendDecisions.slice(0, 5).map((dec) => (
                    <div
                      key={dec.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-surface-secondary)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '0.77rem',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div>
                        <div className="mono">{dec.requestedAction} · {dec.requestedResource}</div>
                        <div style={{ color: 'var(--text-secondary)' }}>{dec.reasonCode}</div>
                      </div>
                      <DecisionBadge decision={mapBackendDecisionToUi(dec.decision)} />
                    </div>
                  ))}
                </div>
              )
            ) : matchedEvents.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                No simulated runtime events matched {policy.id} in the current session.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {matchedEvents.map((evt) => (
                  <div
                    key={evt.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.78rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <strong className="mono" style={{ color: 'var(--accent-primary)' }}>
                        {evt.id}
                      </strong>
                      <div style={{ display: 'flex', gap: 5 }}>
                        <DecisionBadge decision={evt.decision} />
                        <SeverityBadge severity={evt.severity} />
                      </div>
                    </div>
                    <div style={{ color: 'var(--text-secondary)' }}>
                      {evt.agentName} · <span className="mono">{evt.tool}</span> ·{' '}
                      {formatShortTime(evt.timestamp)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {dataMode === 'demo' && (
            <div>
              <div
                className="form-label"
                style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
              >
                <History size={14} /> Version &amp; Modification History
              </div>
              {versionHistory.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Initial version v{policy.version} active in demonstration baseline.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {versionHistory.map((h) => (
                    <div
                      key={h.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-inset)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '0.76rem',
                      }}
                    >
                      <div style={{ fontWeight: 600 }}>{h.changeSummary}</div>
                      <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>
                        {h.changedBy} · {formatShortTime(h.timestamp)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </SlideDrawer>
  );
};
