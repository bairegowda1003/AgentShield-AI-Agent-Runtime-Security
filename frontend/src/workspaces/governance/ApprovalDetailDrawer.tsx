import React from 'react';
import { Bot, Check, Clock, FileCheck2, ShieldAlert, X } from 'lucide-react';
import type { AgentIdentity, ApprovalRequest, AuditRecord } from '@/types/domain';
import { useAuth } from '@/contexts/AuthContext';
import { formatUtcTimestamp } from '@/utils/hash';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import {
  AgentStatusBadge,
  ApprovalStatusBadge,
  DecisionBadge,
  IdentityStatusBadge,
  SeverityBadge,
  StatusBadge,
} from '@/components/badges/StatusBadge';

interface ApprovalDetailDrawerProps {
  request: ApprovalRequest | null;
  agents: AgentIdentity[];
  auditRecords: AuditRecord[];
  onClose: () => void;
  onApprove: (request: ApprovalRequest) => void;
  onReject: (request: ApprovalRequest) => void;
  onInspectAuditRecord: (record: AuditRecord) => void;
}

export const ApprovalDetailDrawer: React.FC<ApprovalDetailDrawerProps> = ({
  request,
  agents,
  auditRecords,
  onClose,
  onApprove,
  onReject,
  onInspectAuditRecord,
}) => {
  const { dataMode, canAdminister } = useAuth();
  const matchedAgent = request ? agents.find((a) => a.id === request.agentId) ?? null : null;
  const linkedAudits = request
    ? auditRecords.filter((rec) => rec.relatedApprovalId === request.id)
    : [];

  return (
    <SlideDrawer
      open={request !== null}
      onClose={onClose}
      title={request ? request.requestedAction : 'Approval Request Details'}
      subtitle={request ? `${request.id} · ${request.toolName} · ${request.agentName}` : undefined}
      footer={
        request && (
          request.status === 'PENDING' && (dataMode === 'demo' || canAdminister) ? (
            <>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => onReject(request)}
              >
                <X size={14} /> Reject Action
              </button>
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={() => onApprove(request)}
              >
                <Check size={14} /> Approve Action
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-secondary btn-sm" disabled>
              {request.status === 'PENDING'
                ? 'Read-Only Role (Admin Required)'
                : `Decision Finalized (${request.status})`}
            </button>
          )
        )
      }
    >
      {request && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <ApprovalStatusBadge status={request.status} />
            <SeverityBadge severity={request.riskLevel} />
            <StatusBadge variant={dataMode === 'api' ? 'cyan' : 'info'}>
              {dataMode === 'api' ? 'LIVE APPROVAL GATE' : 'DEMO APPROVAL GATE'}
            </StatusBadge>
          </div>

          {request.status === 'EXPIRED' && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--status-critical-bg)',
                border: '1px solid var(--status-critical-border)',
                fontSize: '0.81rem',
                color: 'var(--text-secondary)',
              }}
            >
              <strong style={{ color: 'var(--status-critical)' }}>Fail-Closed Expiry:</strong>{' '}
              This request exceeded its approval deadline and was blocked automatically without tool execution.
            </div>
          )}

          {/* Core Request Metadata */}
          <div className="kv-grid">
            <div className="kv-item">
              <span className="kv-label">Request ID</span>
              <span className="kv-value mono">{request.id}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Requested Tool</span>
              <span className="kv-value mono" style={{ color: 'var(--accent-primary)' }}>
                {request.toolName}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Request Timestamp</span>
              <span className="kv-value mono">{formatUtcTimestamp(request.timestamp)}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Expiry Window</span>
              <span className="kv-value mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Clock size={12} style={{ color: 'var(--status-warning)' }} />
                {formatUtcTimestamp(request.expiresAt)}
              </span>
            </div>
          </div>

          {/* Agent Identity */}
          <div
            style={{
              padding: 12,
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-surface-secondary)',
              border: '1px solid var(--border-default)',
              display: 'flex',
              flexDirection: 'column',
              gap: 7,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: '0.84rem' }}>
                <Bot size={15} style={{ color: 'var(--accent-primary)' }} />
                Requesting Agent
              </span>
              <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                {request.agentId}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '0.86rem' }}>{request.agentName}</strong>
              {matchedAgent && (
                <>
                  <IdentityStatusBadge status={matchedAgent.identityStatus} />
                  <AgentStatusBadge status={matchedAgent.status} />
                </>
              )}
            </div>
            <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)' }}>
              Target Resource: <span className="mono">{request.targetResource}</span>
            </div>
          </div>

          {/* Governance Rationale & Policy */}
          <div>
            <div className="form-label" style={{ marginBottom: 5 }}>
              Reason Human Approval Is Required
            </div>
            <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
              {request.reasonForApproval}
            </p>
            <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-primary)', marginTop: 6 }}>
              Triggered Policy: {request.policyTriggered}
            </div>
          </div>

          {/* Risk Factors */}
          <div>
            <div className="form-label" style={{ marginBottom: 6 }}>
              Risk Assessment Factors
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {request.riskFactors.map((factor) => (
                <span key={factor} className="badge badge-warning">
                  {factor}
                </span>
              ))}
            </div>
          </div>

          {/* Decision Trace */}
          <div>
            <div className="form-label" style={{ marginBottom: 6 }}>
              Decision Trace
            </div>
            <ol
              style={{
                paddingLeft: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
                fontSize: '0.81rem',
                color: 'var(--text-primary)',
              }}
            >
              {request.decisionTrace.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>

          {/* Evidence Payload Preview */}
          <div>
            <div className="form-label" style={{ marginBottom: 5 }}>
              Payload Evidence Preview (Simulated)
            </div>
            <pre className="code-block">{request.payloadPreview}</pre>
          </div>

          {/* Reviewer History */}
          {request.reviewedBy && (
            <div
              style={{
                padding: 11,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-inset)',
                border: '1px solid var(--border-default)',
                fontSize: '0.81rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontWeight: 600 }}>Reviewed by {request.reviewedBy}</span>
                {request.reviewedAt && (
                  <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {formatUtcTimestamp(request.reviewedAt)}
                  </span>
                )}
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>
                Rationale: {request.reviewerNote ?? 'Recorded in governance ledger.'}
              </div>
            </div>
          )}

          {/* Linked Audit Trail */}
          <div>
            <div
              className="form-label"
              style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <FileCheck2 size={14} style={{ color: 'var(--accent-primary)' }} />
              Linked Audit Records ({linkedAudits.length})
            </div>
            {linkedAudits.length === 0 ? (
              <div style={{ fontSize: '0.79rem', color: 'var(--text-muted)' }}>
                An immutable SHA-256 audit record will append automatically when an approval or rejection is confirmed.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {linkedAudits.map((aud) => (
                  <button
                    key={aud.id}
                    type="button"
                    onClick={() => onInspectAuditRecord(aud)}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface-secondary)',
                      border: '1px solid var(--border-default)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      textAlign: 'left',
                    }}
                  >
                    <div>
                      <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-primary)' }}>
                        Audit #{aud.sequence} · {aud.id}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {aud.action}
                      </div>
                    </div>
                    <DecisionBadge decision={aud.decision} />
                  </button>
                ))}
              </div>
            )}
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
            Frontend approval simulation updates shared session state and does not trigger live external execution.
          </div>
        </div>
      )}
    </SlideDrawer>
  );
};
