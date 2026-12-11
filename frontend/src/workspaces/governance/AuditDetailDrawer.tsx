import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Link2, ShieldAlert } from 'lucide-react';
import type {
  AgentIdentity,
  ApprovalRequest,
  AuditRecord,
  SecurityEvent,
  SecurityPolicy,
  ThreatDetection,
} from '@/types/domain';
import {
  buildAuditPayloadString,
  computeSha256Hex,
  formatUtcTimestamp,
} from '@/utils/hash';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import {
  ApprovalStatusBadge,
  DecisionBadge,
  SeverityBadge,
  StatusBadge,
  ThreatStatusBadge,
} from '@/components/badges/StatusBadge';

interface AuditDetailDrawerProps {
  record: AuditRecord | null;
  agents: AgentIdentity[];
  policies: SecurityPolicy[];
  approvals: ApprovalRequest[];
  threats: ThreatDetection[];
  events: SecurityEvent[];
  onClose: () => void;
  onInspectApproval?: (approval: ApprovalRequest) => void;
}

export const AuditDetailDrawer: React.FC<AuditDetailDrawerProps> = ({
  record,
  agents,
  policies,
  approvals,
  threats,
  events,
  onClose,
  onInspectApproval,
}) => {
  const [recomputedHash, setRecomputedHash] = useState<string | null>(null);

  useEffect(() => {
    if (!record) {
      setRecomputedHash(null);
      return;
    }
    let cancelled = false;
    const payload = buildAuditPayloadString({
      sequence: record.sequence,
      timestamp: record.timestamp,
      agentName: record.agentName,
      tool: record.tool,
      action: record.action,
      decision: record.decision,
      previousHash: record.previousHash,
    });
    void computeSha256Hex(payload).then((hex) => {
      if (!cancelled) setRecomputedHash(hex);
    });
    return () => {
      cancelled = true;
    };
  }, [record]);

  const relatedAgent = record ? agents.find((a) => a.id === record.agentId) ?? null : null;
  const relatedPolicy = record
    ? policies.find((p) => p.id === record.policyMatched) ?? null
    : null;
  const relatedApproval = record?.relatedApprovalId
    ? approvals.find((a) => a.id === record.relatedApprovalId) ?? null
    : null;
  const relatedThreat = record?.relatedThreatId
    ? threats.find((t) => t.id === record.relatedThreatId) ?? null
    : null;
  const relatedEvent = record?.relatedEventId
    ? events.find((e) => e.id === record.relatedEventId) ?? null
    : null;

  const hashMatches = recomputedHash !== null && record !== null && recomputedHash === record.currentHash;

  return (
    <SlideDrawer
      open={record !== null}
      onClose={onClose}
      title={record ? `Audit Event · ${record.id}` : 'Audit Record'}
      subtitle={
        record
          ? `Sequence #${record.sequence} · ${formatUtcTimestamp(record.timestamp)}`
          : undefined
      }
    >
      {record && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <DecisionBadge decision={record.decision} />
            <SeverityBadge severity={record.severity} />
            <StatusBadge variant={record.verificationStatus === 'VALID' ? 'success' : 'critical'}>
              {record.verificationStatus}
            </StatusBadge>
            <StatusBadge variant="info">BROWSER SHA-256 DEMO</StatusBadge>
          </div>

          <div className="kv-grid">
            <div className="kv-item">
              <span className="kv-label">Event ID / Sequence</span>
              <span className="kv-value mono">
                {record.id} (#{record.sequence})
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Timestamp</span>
              <span className="kv-value mono">{formatUtcTimestamp(record.timestamp)}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Agent Identity</span>
              <span className="kv-value">
                {record.agentName}{' '}
                <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  ({record.agentId})
                </span>
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Tool Name</span>
              <span className="kv-value mono" style={{ color: 'var(--accent-primary)' }}>
                {record.tool}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Related Policy</span>
              <span className="kv-value mono">
                {record.policyMatched}
                {relatedPolicy ? ` · ${relatedPolicy.name}` : ''}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Agent Status</span>
              <span className="kv-value">
                {relatedAgent ? `${relatedAgent.status} (${relatedAgent.identityStatus})` : 'Demo Record'}
              </span>
            </div>
          </div>

          <div>
            <div className="form-label" style={{ marginBottom: 4 }}>
              Recorded Action Summary
            </div>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-surface-secondary)',
                border: '1px solid var(--border-default)',
                fontSize: '0.84rem',
              }}
            >
              {record.action}
            </div>
          </div>

          {/* Cryptographic Hash Chain Verification Breakdown */}
          <div
            style={{
              padding: 12,
              borderRadius: 'var(--radius-md)',
              background: hashMatches ? 'var(--bg-surface-secondary)' : 'var(--status-critical-bg)',
              border: `1px solid ${
                hashMatches ? 'var(--border-default)' : 'var(--status-critical-border)'
              }`,
              display: 'flex',
              flexDirection: 'column',
              gap: 9,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.84rem' }}>
                {hashMatches ? (
                  <CheckCircle2 size={15} style={{ color: 'var(--status-success)' }} />
                ) : (
                  <AlertTriangle size={15} style={{ color: 'var(--status-critical)' }} />
                )}
                SHA-256 Chain Verification
              </span>
              <StatusBadge variant={hashMatches ? 'success' : 'critical'}>
                {hashMatches ? 'HASH MATCHED' : 'MISMATCH DETECTED'}
              </StatusBadge>
            </div>

            <div>
              <div className="kv-label">Previous Hash Link</div>
              <div className="mono" style={{ fontSize: '0.71rem', wordBreak: 'break-all', color: 'var(--text-secondary)' }}>
                {record.previousHash}
              </div>
            </div>

            <div>
              <div className="kv-label">Stored Current Hash</div>
              <div className="mono" style={{ fontSize: '0.71rem', wordBreak: 'break-all', color: 'var(--text-primary)' }}>
                {record.currentHash}
              </div>
            </div>

            {recomputedHash && (
              <div>
                <div className="kv-label">Live Recomputed SHA-256 Digest</div>
                <div
                  className="mono"
                  style={{
                    fontSize: '0.71rem',
                    wordBreak: 'break-all',
                    color: hashMatches ? 'var(--status-success)' : 'var(--status-critical)',
                  }}
                >
                  {recomputedHash}
                </div>
              </div>
            )}
          </div>

          {/* Event Relationship Inspection */}
          <div>
            <div
              className="form-label"
              style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Link2 size={14} style={{ color: 'var(--accent-primary)' }} />
              Event Relationship Inspection
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {relatedApproval && (
                <div
                  style={{
                    padding: '9px 11px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div>
                    <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--accent-primary)' }}>
                      Approval {relatedApproval.id}
                    </div>
                    <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)' }}>
                      {relatedApproval.requestedAction}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ApprovalStatusBadge status={relatedApproval.status} />
                    {onInspectApproval && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onInspectApproval(relatedApproval)}
                      >
                        View
                      </button>
                    )}
                  </div>
                </div>
              )}

              {relatedThreat && (
                <div
                  style={{
                    padding: '9px 11px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div>
                    <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--status-warning)' }}>
                      Threat {relatedThreat.id} · {relatedThreat.detectionRule}
                    </div>
                    <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)' }}>
                      {relatedThreat.title}
                    </div>
                  </div>
                  <ThreatStatusBadge status={relatedThreat.status} />
                </div>
              )}

              {relatedEvent && (
                <div
                  style={{
                    padding: '9px 11px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--accent-primary)' }}>
                    Security Event {relatedEvent.id} · {relatedEvent.eventType} ({relatedEvent.latencyMs}ms)
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                    {relatedEvent.summary}
                  </div>
                </div>
              )}

              {!relatedApproval && !relatedThreat && !relatedEvent && (
                <div style={{ fontSize: '0.79rem', color: 'var(--text-muted)' }}>
                  No secondary threat or approval record linked to this event.
                </div>
              )}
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
            Browser Web Crypto hash checks demonstrate integrity mechanics; production persistence requires backend append-only audit tables.
          </div>
        </div>
      )}
    </SlideDrawer>
  );
};
