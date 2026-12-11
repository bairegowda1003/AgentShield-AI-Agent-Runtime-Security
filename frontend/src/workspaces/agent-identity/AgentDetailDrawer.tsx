import React from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  Edit3,
  KeyRound,
  Power,
  ScrollText,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import type { AgentIdentity, AuditRecord, SecurityEvent } from '@/types/domain';
import { formatShortTime, formatUtcTimestamp, truncateHash } from '@/utils/hash';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import {
  AgentStatusBadge,
  DecisionBadge,
  IdentityStatusBadge,
  StatusBadge,
} from '@/components/badges/StatusBadge';

interface AgentDetailDrawerProps {
  agent: AgentIdentity | null;
  events: SecurityEvent[];
  auditRecords: AuditRecord[];
  onClose: () => void;
  onEdit: (agent: AgentIdentity) => void;
  onRequestStatusChange: (
    agent: AgentIdentity,
    targetStatus: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED'
  ) => void;
}

export const AgentDetailDrawer: React.FC<AgentDetailDrawerProps> = ({
  agent,
  events,
  auditRecords,
  onClose,
  onEdit,
  onRequestStatusChange,
}) => {
  const agentEvents = agent ? events.filter((e) => e.agentId === agent.id).slice(0, 4) : [];
  const agentAudits = agent
    ? auditRecords.filter((a) => a.agentName === agent.name).slice(0, 4)
    : [];

  return (
    <SlideDrawer
      open={agent !== null}
      onClose={onClose}
      title={agent ? agent.name : 'Agent Details'}
      subtitle={agent ? `${agent.id} · ${agent.slug}` : undefined}
      footer={
        agent && (
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(agent)}>
              <Edit3 size={14} /> Edit
            </button>
            {agent.status !== 'ACTIVE' && (
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={() => onRequestStatusChange(agent, 'ACTIVE')}
              >
                <Power size={14} /> Activate
              </button>
            )}
            {agent.status === 'ACTIVE' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onRequestStatusChange(agent, 'INACTIVE')}
              >
                <Power size={14} /> Deactivate
              </button>
            )}
            {agent.status !== 'SUSPENDED' && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => onRequestStatusChange(agent, 'SUSPENDED')}
              >
                <Ban size={14} /> Suspend
              </button>
            )}
          </>
        )
      }
    >
      {agent && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <AgentStatusBadge status={agent.status} />
            <IdentityStatusBadge status={agent.identityStatus} />
            <StatusBadge variant="info">Risk: {agent.riskTier}</StatusBadge>
            <StatusBadge variant="neutral">SIMULATED RECORD</StatusBadge>
          </div>

          <div>
            <div className="form-label" style={{ marginBottom: 4 }}>
              Agent Overview
            </div>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>{agent.purpose}</p>
          </div>

          <div className="kv-grid">
            <div className="kv-item">
              <span className="kv-label">Agent ID</span>
              <span className="kv-value mono">{agent.id}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Owner &amp; Team</span>
              <span className="kv-value">
                {agent.owner} ({agent.department})
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Model Provider &amp; Name</span>
              <span className="kv-value mono">
                {agent.modelProvider} · {agent.modelName}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Endpoint</span>
              <span className="kv-value mono" style={{ fontSize: '0.78rem' }}>
                {agent.endpoint || 'Not configured (demo)'}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Registered</span>
              <span className="kv-value mono">{formatUtcTimestamp(agent.createdAt)}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">24h Requests / Blocked</span>
              <span className="kv-value mono">
                {agent.requestsToday} / {agent.blockedToday} blocked
              </span>
            </div>
          </div>

          <div>
            <div
              className="form-label"
              style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
            >
              <KeyRound size={14} /> Identity Verification Information
            </div>
            <div
              style={{
                padding: 11,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-surface-secondary)',
                border: '1px solid var(--border-default)',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.81rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Identity Type:</span>
                <span className="mono">{agent.verificationMethod}</span>
              </div>
              <pre className="code-block" style={{ padding: '7px 9px' }}>
                {agent.identityFingerprint}
              </pre>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'flex', gap: 6 }}>
                <ShieldAlert size={14} style={{ flexShrink: 0, color: 'var(--status-warning)' }} />
                <span>
                  Simulated frontend identity state. Real cryptographic attestation and credential issuance occur only after FastAPI + SPIFFE/Ed25519 backend integration.
                </span>
              </div>
            </div>
          </div>

          <div>
            <div
              className="form-label"
              style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
            >
              <Wrench size={14} /> Assigned Tools &amp; Granted Permissions
            </div>
            <div
              style={{
                padding: 12,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-surface-secondary)',
                border: '1px solid var(--border-default)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                {agent.permissionsSummary}
              </div>
              <div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                  TOOLS ({agent.assignedTools.length})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {agent.assignedTools.map((tool) => (
                    <span key={tool} className="badge badge-cyan">
                      <CheckCircle2 size={11} /> {tool}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                  PERMISSION SCOPES ({agent.requestedPermissions.length})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {agent.requestedPermissions.map((perm) => (
                    <span key={perm} className="badge badge-neutral">
                      {perm}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div>
            <div
              className="form-label"
              style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
            >
              <Activity size={14} /> Recent Activity (Simulated)
            </div>
            {agentEvents.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                No recent gateway events recorded for this agent in current session.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {agentEvents.map((evt) => (
                  <div
                    key={evt.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.78rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <div>
                      <span className="mono" style={{ color: 'var(--accent-primary)' }}>
                        {evt.tool}
                      </span>{' '}
                      · {evt.eventType}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <DecisionBadge decision={evt.decision} />
                      <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        {formatShortTime(evt.timestamp)}
                      </span>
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
              <ScrollText size={14} /> Audit Event References
            </div>
            {agentAudits.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                No SHA-256 audit references linked to this agent yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {agentAudits.map((aud) => (
                  <div
                    key={aud.id}
                    style={{
                      padding: '7px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-inset)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.76rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span className="mono" style={{ color: 'var(--accent-secondary)' }}>
                      {aud.id} (#{aud.sequence})
                    </span>
                    <span className="mono" style={{ color: 'var(--text-muted)' }}>
                      {truncateHash(aud.currentHash, 10, 6)}
                    </span>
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
