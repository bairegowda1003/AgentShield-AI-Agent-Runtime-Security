import React from 'react';
import { Copy, Edit3, History, Power, ScrollText, Trash2 } from 'lucide-react';
import type { PolicyHistoryEntry, SecurityEvent, SecurityPolicy } from '@/types/domain';
import { formatShortTime, formatUtcTimestamp } from '@/utils/hash';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import { DecisionBadge, SeverityBadge, StatusBadge } from '@/components/badges/StatusBadge';
import { POLICY_CATEGORY_LABELS } from './policyConstants';

interface PolicyDetailDrawerProps {
  policy: SecurityPolicy | null;
  events: SecurityEvent[];
  policyHistory: PolicyHistoryEntry[];
  onClose: () => void;
  onEdit: (policy: SecurityPolicy) => void;
  onDuplicate: (policy: SecurityPolicy) => void;
  onToggleEnabled: (policy: SecurityPolicy) => void;
  onRequestDelete: (policy: SecurityPolicy) => void;
}

export const PolicyDetailDrawer: React.FC<PolicyDetailDrawerProps> = ({
  policy,
  events,
  policyHistory,
  onClose,
  onEdit,
  onDuplicate,
  onToggleEnabled,
  onRequestDelete,
}) => {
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
        policy && (
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onEdit(policy)}
            >
              <Edit3 size={14} /> Edit
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onDuplicate(policy)}
            >
              <Copy size={14} /> Duplicate
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onToggleEnabled(policy)}
            >
              <Power size={14} /> {policy.enabled ? 'Disable' : 'Enable'}
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => onRequestDelete(policy)}
            >
              <Trash2 size={14} /> Delete
            </button>
          </>
        )
      }
    >
      {policy && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <DecisionBadge decision={policy.decision} />
            <StatusBadge variant={policy.enabled ? 'success' : 'neutral'}>
              {policy.enabled ? 'ENABLED' : 'DISABLED'}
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
              <span className="kv-label">Author</span>
              <span className="kv-value">{policy.author}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Last Updated</span>
              <span className="kv-value mono">{formatUtcTimestamp(policy.updatedAt)}</span>
            </div>
          </div>

          <div>
            <div className="form-label" style={{ marginBottom: 6 }}>
              Condition Expression
            </div>
            <pre className="code-block">{policy.conditionExpression}</pre>
          </div>

          <div>
            <div className="form-label" style={{ marginBottom: 4 }}>
              Security Rationale
            </div>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>{policy.rationale}</p>
          </div>

          <div>
            <div
              className="form-label"
              style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
            >
              <ScrollText size={14} /> Simulated Decision History
            </div>
            {matchedEvents.length === 0 ? (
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
                      <span className="mono" style={{ fontWeight: 600 }}>
                        {evt.id} · {evt.agentName}
                      </span>
                      <div style={{ display: 'flex', gap: 5 }}>
                        <DecisionBadge decision={evt.decision} />
                        <SeverityBadge severity={evt.severity} />
                      </div>
                    </div>
                    <div style={{ color: 'var(--text-secondary)' }}>
                      Tool: <code style={{ color: 'var(--accent-secondary)' }}>{evt.tool}</code> ·{' '}
                      {formatShortTime(evt.timestamp)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div
              className="form-label"
              style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
            >
              <History size={14} /> Version History
            </div>
            {versionHistory.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Initial demonstration version v{policy.version}.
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
                      fontSize: '0.77rem',
                    }}
                  >
                    <div>{h.changeSummary}</div>
                    <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 3 }}>
                      {h.changedBy} · {formatUtcTimestamp(h.timestamp)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </SlideDrawer>
  );
};
