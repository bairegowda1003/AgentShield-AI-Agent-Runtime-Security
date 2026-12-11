import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Link2,
  List,
  RotateCcw,
  Scale,
  ScrollText,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import type { ApprovalRequest, AuditRecord } from '@/types/domain';
import { formatShortTime, formatUtcTimestamp, truncateHash } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import {
  DecisionBadge,
  SeverityBadge,
  StatusBadge,
} from '@/components/badges/StatusBadge';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { DataTable, type DataColumn } from '@/components/tables/DataTable';
import { EmptyState } from '@/components/feedback/StateViews';

export const GovernancePage: React.FC = () => {
  const {
    approvals,
    resolveApproval,
    auditRecords,
    tamperSimulated,
    simulateAuditTamper,
    verifyAuditChain,
    restoreAuditChain,
  } = useAppState();
  const { pushToast } = useToast();

  const [section, setSection] = useState<'approvals' | 'audit'>('approvals');
  const [auditView, setAuditView] = useState<'chain' | 'table'>('chain');
  const [confirmState, setConfirmState] = useState<{
    request: ApprovalRequest;
    decision: 'APPROVED' | 'REJECTED';
  } | null>(null);
  const [verifyMessage, setVerifyMessage] = useState<{
    valid: boolean;
    text: string;
  } | null>(null);

  const pendingApprovals = approvals.filter((a) => a.status === 'PENDING');
  const historyApprovals = approvals.filter((a) => a.status !== 'PENDING');

  const handleConfirmApproval = async (note: string) => {
    if (!confirmState) return;
    await resolveApproval(confirmState.request.id, confirmState.decision, note);
    pushToast({
      title:
        confirmState.decision === 'APPROVED'
          ? `Approved ${confirmState.request.id}`
          : `Rejected ${confirmState.request.id}`,
      description: 'Decision recorded and appended to the SHA-256 hash-chained audit log.',
      tone: confirmState.decision === 'APPROVED' ? 'success' : 'warning',
    });
    setConfirmState(null);
  };

  const handleVerifyChain = async () => {
    const result = await verifyAuditChain();
    if (result.valid) {
      setVerifyMessage({
        valid: true,
        text: `Verified ${auditRecords.length} audit records. All SHA-256 hash links match sequentially.`,
      });
      pushToast({
        title: 'Audit integrity verified',
        description: 'Zero tampering detected across the SHA-256 chain.',
        tone: 'success',
      });
    } else {
      setVerifyMessage({
        valid: false,
        text: `Integrity failure detected at sequence #${result.brokenSequence}! Computed SHA-256 does not match stored hash.`,
      });
      pushToast({
        title: 'Audit chain tampering detected',
        description: `Broken hash link identified at sequence #${result.brokenSequence}.`,
        tone: 'error',
      });
    }
  };

  const auditColumns: DataColumn<AuditRecord>[] = [
    {
      key: 'id',
      header: 'Event ID',
      render: (row) => (
        <span className="mono" style={{ fontWeight: 600, color: 'var(--accent-primary)' }}>
          {row.id}
        </span>
      ),
    },
    {
      key: 'timestamp',
      header: 'Timestamp',
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
          {formatShortTime(row.timestamp)}
        </span>
      ),
    },
    {
      key: 'agent',
      header: 'Agent',
      render: (row) => <span style={{ fontWeight: 500 }}>{row.agentName}</span>,
    },
    {
      key: 'tool',
      header: 'Tool / Action',
      render: (row) => (
        <div>
          <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--accent-secondary)' }}>
            {row.tool}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{row.action}</div>
        </div>
      ),
    },
    {
      key: 'decision',
      header: 'Decision',
      render: (row) => <DecisionBadge decision={row.decision} />,
    },
    {
      key: 'prevHash',
      header: 'Previous Hash',
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }} title={row.previousHash}>
          {truncateHash(row.previousHash)}
        </span>
      ),
    },
    {
      key: 'currHash',
      header: 'Current Hash',
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.73rem' }} title={row.currentHash}>
          {truncateHash(row.currentHash)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Integrity',
      render: (row) =>
        row.verificationStatus === 'VALID' ? (
          <StatusBadge variant="success">VALID</StatusBadge>
        ) : (
          <StatusBadge variant="critical">TAMPERED</StatusBadge>
        ),
    },
  ];

  return (
    <div>
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Approval &amp; Audit Center</h1>
          <p className="workspace-subtitle">
            Human-in-the-loop governance for high-risk tool actions and tamper-evident SHA-256 audit verification.
          </p>
        </div>

        <div className="workspace-actions">
          <div className="tabs-bar">
            <button
              type="button"
              className={`tab-btn ${section === 'approvals' ? 'active' : ''}`}
              onClick={() => setSection('approvals')}
            >
              <Scale size={13} style={{ marginRight: 5, verticalAlign: 'text-bottom' }} />
              Approvals ({pendingApprovals.length} pending)
            </button>
            <button
              type="button"
              className={`tab-btn ${section === 'audit' ? 'active' : ''}`}
              onClick={() => setSection('audit')}
            >
              <ScrollText size={13} style={{ marginRight: 5, verticalAlign: 'text-bottom' }} />
              Audit Explorer ({auditRecords.length})
            </button>
          </div>
        </div>
      </div>

      <DemoBanner
        tag="DEMONSTRATION DATA"
        message="Approval workflows and audit hash chains below use demonstration records. SHA-256 chain computation runs genuinely in-browser via Web Crypto API."
      />

      {section === 'approvals' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-header">
              <div className="card-title-wrap">
                <div className="card-title">Pending High-Risk Approvals ({pendingApprovals.length})</div>
                <div className="card-subtitle">
                  Each approval or rejection requires confirmation with rationale and appends a linked Audit record
                </div>
              </div>
            </div>
            <div className="card-body">
              {pendingApprovals.length === 0 ? (
                <EmptyState
                  title="No pending approval requests"
                  description="All human-in-the-loop governance requests in this demonstration session have been resolved."
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {pendingApprovals.map((req) => (
                    <div
                      key={req.id}
                      style={{
                        padding: 15,
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--bg-surface-secondary)',
                        border: '1px solid var(--border-default)',
                        borderLeft: `3px solid ${
                          req.riskLevel === 'HIGH' || req.riskLevel === 'CRITICAL'
                            ? 'var(--status-warning)'
                            : 'var(--accent-secondary)'
                        }`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
                            {req.id}
                          </span>
                          <SeverityBadge severity={req.riskLevel} />
                          <strong style={{ fontSize: '0.95rem' }}>{req.requestedAction}</strong>
                        </div>
                        <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                          {formatUtcTimestamp(req.timestamp)}
                        </span>
                      </div>

                      <div className="kv-grid">
                        <div className="kv-item">
                          <span className="kv-label">Requesting Agent</span>
                          <span className="kv-value">{req.agentName}</span>
                        </div>
                        <div className="kv-item">
                          <span className="kv-label">Target Resource / Tool</span>
                          <span className="kv-value mono">
                            {req.toolName} → {req.targetResource}
                          </span>
                        </div>
                      </div>

                      <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                        <strong>Reason for Approval:</strong> {req.reasonForApproval}{' '}
                        <span className="mono" style={{ color: 'var(--accent-secondary)', fontSize: '0.75rem' }}>
                          ({req.policyTriggered})
                        </span>
                      </div>

                      <pre className="code-block" style={{ padding: '8px 10px' }}>
                        {req.payloadPreview}
                      </pre>

                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10 }}>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => setConfirmState({ request: req, decision: 'REJECTED' })}
                        >
                          <X size={14} /> Reject Action
                        </button>
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          onClick={() => setConfirmState({ request: req, decision: 'APPROVED' })}
                        >
                          <Check size={14} /> Approve Action
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div className="card-title-wrap">
                <div className="card-title">Approval History ({historyApprovals.length})</div>
                <div className="card-subtitle">Resolved human governance decisions</div>
              </div>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {historyApprovals.map((item) => (
                <div
                  key={item.id}
                  style={{
                    padding: '11px 14px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--accent-primary)' }}>
                        {item.id}
                      </span>
                      <strong style={{ fontSize: '0.88rem' }}>{item.requestedAction}</strong>
                      <StatusBadge variant={item.status === 'APPROVED' ? 'success' : 'critical'}>
                        {item.status}
                      </StatusBadge>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                      Reviewer: {item.reviewedBy} · Note: {item.reviewerNote}
                    </div>
                  </div>
                  <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    {item.reviewedAt ? formatShortTime(item.reviewedAt) : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* Audit Explorer */
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <ScrollText size={17} style={{ color: 'var(--accent-primary)' }} />
                Tamper-Evident Audit Explorer
              </div>
              <div className="card-subtitle">
                Each record chains the previous entry&apos;s SHA-256 digest into its payload hash
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <div className="tabs-bar">
                <button
                  type="button"
                  className={`tab-btn ${auditView === 'chain' ? 'active' : ''}`}
                  onClick={() => setAuditView('chain')}
                >
                  <Link2 size={13} style={{ marginRight: 4, verticalAlign: 'text-bottom' }} />
                  Chain View
                </button>
                <button
                  type="button"
                  className={`tab-btn ${auditView === 'table' ? 'active' : ''}`}
                  onClick={() => setAuditView('table')}
                >
                  <List size={13} style={{ marginRight: 4, verticalAlign: 'text-bottom' }} />
                  Table
                </button>
              </div>

              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleVerifyChain()}
              >
                <ShieldCheck size={14} /> Verify Hash Chain
              </button>

              {!tamperSimulated ? (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    simulateAuditTamper();
                    setVerifyMessage(null);
                    pushToast({
                      title: 'Tampering simulated on record #2',
                      description: 'Click "Verify Hash Chain" to verify detection.',
                      tone: 'warning',
                    });
                  }}
                >
                  <AlertTriangle size={14} /> Simulate Tamper
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    void restoreAuditChain();
                    setVerifyMessage(null);
                    pushToast({
                      title: 'Valid audit chain restored',
                      description: 'All demonstration records recomputed cleanly.',
                      tone: 'info',
                    });
                  }}
                >
                  <RotateCcw size={14} /> Restore Valid Chain
                </button>
              )}
            </div>
          </div>

          {verifyMessage && (
            <div
              style={{
                margin: '14px 18px 0',
                padding: '10px 14px',
                borderRadius: 'var(--radius-sm)',
                border: `1px solid ${
                  verifyMessage.valid ? 'var(--status-success-border)' : 'var(--status-critical-border)'
                }`,
                background: verifyMessage.valid ? 'var(--status-success-bg)' : 'var(--status-critical-bg)',
                color: verifyMessage.valid ? 'var(--status-success)' : 'var(--status-critical)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.84rem',
                fontWeight: 600,
              }}
              role="status"
            >
              {verifyMessage.valid ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
              {verifyMessage.text}
            </div>
          )}

          {auditView === 'chain' ? (
            <div className="card-body">
              <div className="audit-chain-list">
                {auditRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className={`audit-chain-node ${rec.verificationStatus === 'TAMPERED' ? 'tampered' : ''}`}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="badge badge-neutral">#{rec.sequence}</span>
                        <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
                          {rec.id}
                        </span>
                        <DecisionBadge decision={rec.decision} />
                        {rec.verificationStatus === 'VALID' ? (
                          <StatusBadge variant="success">VALID</StatusBadge>
                        ) : (
                          <StatusBadge variant="critical">TAMPERED</StatusBadge>
                        )}
                      </div>
                      <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                        {formatUtcTimestamp(rec.timestamp)}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.85rem' }}>
                      <strong>{rec.agentName}</strong> invoked{' '}
                      <code style={{ color: 'var(--accent-secondary)' }}>{rec.tool}</code> — {rec.action}
                    </div>

                    <div className="hash-link-strip">
                      <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        <span style={{ color: 'var(--text-muted)' }}>PREV: </span>
                        <span title={rec.previousHash}>{truncateHash(rec.previousHash, 14, 8)}</span>
                      </div>
                      <ArrowRight size={14} style={{ color: 'var(--accent-primary)' }} />
                      <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        <span style={{ color: 'var(--text-muted)' }}>CURR: </span>
                        <span title={rec.currentHash}>{truncateHash(rec.currentHash, 14, 8)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="card-body" style={{ padding: 0, marginTop: 10 }}>
              <DataTable columns={auditColumns} rows={auditRecords} rowKey={(r) => r.id} pageSize={10} />
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmState !== null}
        title={
          confirmState?.decision === 'APPROVED'
            ? `Approve ${confirmState.request.id}?`
            : `Reject ${confirmState?.request.id}?`
        }
        description={
          confirmState
            ? `${confirmState.request.agentName} requested: "${confirmState.request.requestedAction}" on ${confirmState.request.targetResource}.`
            : ''
        }
        confirmLabel={confirmState?.decision === 'APPROVED' ? 'Confirm Approval' : 'Confirm Rejection'}
        tone={confirmState?.decision === 'APPROVED' ? 'success' : 'danger'}
        requireNote
        onCancel={() => setConfirmState(null)}
        onConfirm={(note) => void handleConfirmApproval(note)}
      />
    </div>
  );
};
