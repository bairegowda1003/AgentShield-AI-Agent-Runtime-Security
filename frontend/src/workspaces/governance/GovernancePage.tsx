import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Hourglass,
  Link2,
  List,
  RefreshCw,
  RotateCcw,
  Scale,
  ScrollText,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import type {
  ApprovalRequest,
  ApprovalStatus,
  AuditRecord,
  DecisionType,
  SeverityLevel,
} from '@/types/domain';
import { formatShortTime, formatUtcTimestamp, truncateHash } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import { MetricCard } from '@/components/cards/MetricCard';
import {
  ApprovalStatusBadge,
  DecisionBadge,
  SeverityBadge,
  StatusBadge,
} from '@/components/badges/StatusBadge';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { DataTable, type DataColumn } from '@/components/tables/DataTable';
import { EmptyState } from '@/components/feedback/StateViews';
import { GovernanceWorkflowSection } from './GovernanceWorkflowSection';
import { ApprovalDetailDrawer } from './ApprovalDetailDrawer';
import { AuditDetailDrawer } from './AuditDetailDrawer';

const RISK_ORDER: Record<SeverityLevel, number> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

export const GovernancePage: React.FC = () => {
  const {
    dataMode,
    agents,
    policies,
    threats,
    events,
    approvals,
    resolveApproval,
    auditRecords,
    auditVerify,
    tamperSimulated,
    simulateAuditTamper,
    verifyAuditChain,
    restoreAuditChain,
    isRefreshing,
    refreshDashboard,
  } = useAppState();
  const { canAdminister } = useAuth();
  const { pushToast } = useToast();

  const [section, setSection] = useState<'approvals' | 'audit'>('approvals');
  const [auditView, setAuditView] = useState<'chain' | 'table'>('chain');

  // Approval filters & inspection
  const [approvalSearch, setApprovalSearch] = useState('');
  const [approvalStatusFilter, setApprovalStatusFilter] = useState<'ALL' | ApprovalStatus>('ALL');
  const [approvalRiskFilter, setApprovalRiskFilter] = useState<'ALL' | SeverityLevel>('ALL');
  const [selectedApprovalId, setSelectedApprovalId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    request: ApprovalRequest;
    decision: 'APPROVED' | 'REJECTED';
  } | null>(null);

  // Audit filters & inspection
  const [auditSearch, setAuditSearch] = useState('');
  const [auditDecisionFilter, setAuditDecisionFilter] = useState<'ALL' | DecisionType>('ALL');
  const [auditSeverityFilter, setAuditSeverityFilter] = useState<'ALL' | SeverityLevel>('ALL');
  const [auditIntegrityFilter, setAuditIntegrityFilter] = useState<'ALL' | 'VALID' | 'TAMPERED'>(
    'ALL'
  );
  const [selectedAuditId, setSelectedAuditId] = useState<string | null>(null);
  const [verifyMessage, setVerifyMessage] = useState<{ valid: boolean; text: string } | null>(null);

  const approvalStats = useMemo(
    () => ({
      total: approvals.length,
      pending: approvals.filter((a) => a.status === 'PENDING').length,
      approved: approvals.filter((a) => a.status === 'APPROVED').length,
      rejected: approvals.filter((a) => a.status === 'REJECTED').length,
      expired: approvals.filter((a) => a.status === 'EXPIRED').length,
    }),
    [approvals]
  );

  const filteredApprovals = useMemo(() => {
    const q = approvalSearch.trim().toLowerCase();
    return approvals.filter((req) => {
      if (approvalStatusFilter !== 'ALL' && req.status !== approvalStatusFilter) return false;
      if (approvalRiskFilter !== 'ALL' && req.riskLevel !== approvalRiskFilter) return false;
      if (!q) return true;
      return (
        req.id.toLowerCase().includes(q) ||
        req.agentName.toLowerCase().includes(q) ||
        req.agentId.toLowerCase().includes(q) ||
        req.toolName.toLowerCase().includes(q) ||
        req.requestedAction.toLowerCase().includes(q) ||
        req.targetResource.toLowerCase().includes(q) ||
        req.policyTriggered.toLowerCase().includes(q)
      );
    });
  }, [approvals, approvalSearch, approvalStatusFilter, approvalRiskFilter]);

  const historyApprovals = useMemo(
    () => approvals.filter((a) => a.status !== 'PENDING'),
    [approvals]
  );

  const selectedApproval = useMemo(
    () => (selectedApprovalId ? approvals.find((a) => a.id === selectedApprovalId) ?? null : null),
    [approvals, selectedApprovalId]
  );

  const selectedAudit = useMemo(
    () => (selectedAuditId ? auditRecords.find((r) => r.id === selectedAuditId) ?? null : null),
    [auditRecords, selectedAuditId]
  );

  const highlightedTraceRequest = useMemo(
    () => selectedApproval ?? approvals.find((a) => a.status === 'PENDING') ?? approvals[0] ?? null,
    [selectedApproval, approvals]
  );

  const filteredAudits = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditRecords.filter((rec) => {
      if (auditDecisionFilter !== 'ALL' && rec.decision !== auditDecisionFilter) return false;
      if (auditSeverityFilter !== 'ALL' && rec.severity !== auditSeverityFilter) return false;
      if (auditIntegrityFilter !== 'ALL' && rec.verificationStatus !== auditIntegrityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        rec.id.toLowerCase().includes(q) ||
        rec.agentName.toLowerCase().includes(q) ||
        rec.agentId.toLowerCase().includes(q) ||
        rec.tool.toLowerCase().includes(q) ||
        rec.action.toLowerCase().includes(q) ||
        rec.policyMatched.toLowerCase().includes(q) ||
        rec.currentHash.toLowerCase().includes(q) ||
        rec.previousHash.toLowerCase().includes(q)
      );
    });
  }, [auditRecords, auditSearch, auditDecisionFilter, auditSeverityFilter, auditIntegrityFilter]);

  const resetApprovalFilters = () => {
    setApprovalSearch('');
    setApprovalStatusFilter('ALL');
    setApprovalRiskFilter('ALL');
  };

  const resetAuditFilters = () => {
    setAuditSearch('');
    setAuditDecisionFilter('ALL');
    setAuditSeverityFilter('ALL');
    setAuditIntegrityFilter('ALL');
  };

  const handleConfirmApproval = async (note: string) => {
    if (!confirmState) return;
    try {
      await resolveApproval(confirmState.request.id, confirmState.decision, note);
      pushToast({
        title:
          confirmState.decision === 'APPROVED'
            ? `Approved ${confirmState.request.id}`
            : `Rejected ${confirmState.request.id}`,
        description:
          dataMode === 'api'
            ? 'Decision persisted in backend governance store and recorded in SHA-256 audit chain.'
            : 'Session state updated across Command Center & Approval Queue; SHA-256 audit record appended.',
        tone: confirmState.decision === 'APPROVED' ? 'success' : 'warning',
      });
      setConfirmState(null);
    } catch (err: unknown) {
      pushToast({
        title: 'Governance Action Rejected',
        description: err instanceof Error ? err.message : 'Unable to persist approval decision.',
        tone: 'error',
      });
    }
  };

  const handleVerifyChain = async () => {
    try {
      const result = await verifyAuditChain();
      if (result.valid) {
        setVerifyMessage({
          valid: true,
          text:
            dataMode === 'api'
              ? `Verified ${auditVerify?.verifiedRecords ?? auditRecords.length} backend SHA-256 audit records (${auditVerify?.status ?? 'VALID'}).`
              : `Verified ${auditRecords.length} audit records via Web Crypto SHA-256. Every hash link matches sequentially.`,
        });
        pushToast({
          title: 'Audit integrity verified',
          description: 'Zero tampering detected across the SHA-256 hash chain.',
          tone: 'success',
        });
      } else {
        setVerifyMessage({
          valid: false,
          text: `Integrity failure detected${result.brokenSequence ? ` at sequence #${result.brokenSequence}` : ''}! Recomputed SHA-256 differs from stored hash.`,
        });
        pushToast({
          title: 'Audit tampering detected',
          description: `Broken SHA-256 hash identified${result.brokenSequence ? ` at sequence #${result.brokenSequence}` : ''}.`,
          tone: 'error',
        });
      }
    } catch (err: unknown) {
      pushToast({
        title: 'Audit Verification Failed',
        description: err instanceof Error ? err.message : 'Unable to verify audit hash chain.',
        tone: 'error',
      });
    }
  };

  const approvalColumns: DataColumn<ApprovalRequest>[] = [
    {
      key: 'id',
      header: 'Request ID',
      sortable: true,
      sortAccessor: (row) => row.id,
      render: (row) => (
        <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
          {row.id}
        </span>
      ),
    },
    {
      key: 'agent',
      header: 'Agent Identity',
      sortable: true,
      sortAccessor: (row) => row.agentName,
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.83rem' }}>{row.agentName}</div>
          <div className="mono" style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
            {row.agentId}
          </div>
        </div>
      ),
    },
    {
      key: 'toolAction',
      header: 'Tool & Requested Action',
      sortable: true,
      sortAccessor: (row) => row.requestedAction,
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.83rem' }}>{row.requestedAction}</div>
          <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-secondary)' }}>
            {row.toolName} → {row.targetResource}
          </div>
        </div>
      ),
    },
    {
      key: 'risk',
      header: 'Risk',
      sortable: true,
      sortAccessor: (row) => RISK_ORDER[row.riskLevel],
      render: (row) => <SeverityBadge severity={row.riskLevel} />,
    },
    {
      key: 'policy',
      header: 'Related Policy',
      sortable: true,
      sortAccessor: (row) => row.relatedPolicyId,
      hideOnMobile: true,
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--accent-primary)' }}>
          {row.relatedPolicyId}
        </span>
      ),
    },
    {
      key: 'timing',
      header: 'Requested / Expiry',
      sortable: true,
      sortAccessor: (row) => row.timestamp,
      render: (row) => (
        <div>
          <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
            {formatShortTime(row.timestamp)}
          </div>
          <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
            {row.expirySummary}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortAccessor: (row) => row.status,
      render: (row) => <ApprovalStatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setSelectedApprovalId(row.id)}
          >
            <Eye size={13} /> Details
          </button>
          {row.status === 'PENDING' && (dataMode === 'demo' || canAdminister) && (
            <>
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={() => setConfirmState({ request: row, decision: 'APPROVED' })}
                aria-label={`Approve ${row.id}`}
                title="Approve Action"
              >
                <Check size={13} />
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => setConfirmState({ request: row, decision: 'REJECTED' })}
                aria-label={`Reject ${row.id}`}
                title="Reject Action"
              >
                <X size={13} />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const auditColumns: DataColumn<AuditRecord>[] = [
    {
      key: 'id',
      header: 'Event ID',
      sortable: true,
      sortAccessor: (row) => row.sequence,
      render: (row) => (
        <div>
          <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
            {row.id}
          </span>
          <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
            seq #{row.sequence}
          </div>
        </div>
      ),
    },
    {
      key: 'timestamp',
      header: 'Timestamp',
      sortable: true,
      sortAccessor: (row) => row.timestamp,
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
          {formatShortTime(row.timestamp)}
        </span>
      ),
    },
    {
      key: 'agent',
      header: 'Agent Identity',
      sortable: true,
      sortAccessor: (row) => row.agentName,
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.82rem' }}>{row.agentName}</div>
          <div className="mono" style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
            {row.agentId}
          </div>
        </div>
      ),
    },
    {
      key: 'tool',
      header: 'Tool & Action',
      sortable: true,
      sortAccessor: (row) => row.tool,
      render: (row) => (
        <div>
          <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-secondary)' }}>
            {row.tool}
          </div>
          <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}>{row.action}</div>
        </div>
      ),
    },
    {
      key: 'decision',
      header: 'Decision',
      sortable: true,
      sortAccessor: (row) => row.decision,
      render: (row) => <DecisionBadge decision={row.decision} />,
    },
    {
      key: 'severity',
      header: 'Severity',
      sortable: true,
      sortAccessor: (row) => RISK_ORDER[row.severity],
      render: (row) => <SeverityBadge severity={row.severity} />,
    },
    {
      key: 'policy',
      header: 'Policy',
      sortable: true,
      sortAccessor: (row) => row.policyMatched,
      hideOnMobile: true,
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-primary)' }}>
          {row.policyMatched}
        </span>
      ),
    },
    {
      key: 'prevHash',
      header: 'Previous Hash',
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }} title={row.previousHash}>
          {truncateHash(row.previousHash, 8, 5)}
        </span>
      ),
    },
    {
      key: 'currHash',
      header: 'Current Hash',
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.72rem' }} title={row.currentHash}>
          {truncateHash(row.currentHash, 8, 5)}
        </span>
      ),
    },
    {
      key: 'integrity',
      header: 'Integrity',
      sortable: true,
      sortAccessor: (row) => row.verificationStatus,
      render: (row) =>
        row.verificationStatus === 'VALID' ? (
          <StatusBadge variant="success">VALID</StatusBadge>
        ) : (
          <StatusBadge variant="critical">TAMPERED</StatusBadge>
        ),
    },
    {
      key: 'actions',
      header: 'Inspect',
      render: (row) => (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedAuditId(row.id);
          }}
        >
          <Eye size={13} /> Inspect
        </button>
      ),
    },
  ];

  const validAuditCount = auditRecords.filter((r) => r.verificationStatus === 'VALID').length;
  const tamperedAuditCount = auditRecords.filter((r) => r.verificationStatus === 'TAMPERED').length;

  return (
    <div>
      {/* Workspace Header */}
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Approval &amp; Audit Center</h1>
          <p className="workspace-subtitle">
            Human-in-the-loop governance for high-risk tool calls and tamper-evident SHA-256 audit verification.
          </p>
        </div>

        <div className="workspace-actions">
          <StatusBadge variant={dataMode === 'api' ? 'success' : 'warning'}>
            {dataMode === 'api' ? 'LIVE HITL & SHA-256 AUDIT CHAIN' : 'DEMO DATA / SIMULATED GOVERNANCE'}
          </StatusBadge>
          <div className="tabs-bar">
            <button
              type="button"
              className={`tab-btn ${section === 'approvals' ? 'active' : ''}`}
              onClick={() => setSection('approvals')}
            >
              <Scale size={13} style={{ marginRight: 5, verticalAlign: 'text-bottom' }} />
              Approvals ({approvalStats.pending} pending)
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
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void refreshDashboard()}
            disabled={isRefreshing}
          >
            <RefreshCw size={14} className={isRefreshing ? 'spin' : undefined} />
            Refresh
          </button>
        </div>
      </div>

      {dataMode === 'demo' && (
        <DemoBanner
          tag="DEMONSTRATION GOVERNANCE & AUDIT"
          message="Approval workflows and audit chains use session demonstration fixtures. Connect FastAPI backend for persistent approval enforcement."
        />
      )}

      {section === 'approvals' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Approval Statistics */}
          <div className="kpi-5-grid">
            <MetricCard
              label="Total Requests"
              value={approvalStats.total}
              subtitle="All session governance gates"
              icon={Scale}
              tone="cyan"
              onClick={resetApprovalFilters}
            />
            <MetricCard
              label="Pending Approvals"
              value={approvalStats.pending}
              subtitle="Awaiting human decision"
              icon={Clock}
              tone="warning"
              onClick={() =>
                setApprovalStatusFilter((p) => (p === 'PENDING' ? 'ALL' : 'PENDING'))
              }
            />
            <MetricCard
              label="Approved"
              value={approvalStats.approved}
              subtitle="Authorized with rationale"
              icon={CheckCircle2}
              tone="success"
              onClick={() =>
                setApprovalStatusFilter((p) => (p === 'APPROVED' ? 'ALL' : 'APPROVED'))
              }
            />
            <MetricCard
              label="Rejected"
              value={approvalStats.rejected}
              subtitle="Denied by reviewer"
              icon={XCircle}
              tone="critical"
              onClick={() =>
                setApprovalStatusFilter((p) => (p === 'REJECTED' ? 'ALL' : 'REJECTED'))
              }
            />
            <MetricCard
              label="Expired"
              value={approvalStats.expired}
              subtitle="Fail-closed SLA timeout"
              icon={Hourglass}
              tone="default"
              onClick={() =>
                setApprovalStatusFilter((p) => (p === 'EXPIRED' ? 'ALL' : 'EXPIRED'))
              }
            />
          </div>

          {/* Human-in-the-Loop Governance Workflow */}
          <GovernanceWorkflowSection highlightedRequest={highlightedTraceRequest} />

          {/* Approval Registry Table */}
          <section className="card" aria-label="Approval Requests Registry">
            <div className="card-header">
              <div className="card-title-wrap">
                <div className="card-title">
                  Approval Requests ({filteredApprovals.length})
                </div>
                <div className="card-subtitle">
                  Approve or reject PENDING actions (requires mandatory confirmation reason); expired actions remain fail-closed
                </div>
              </div>
              {(approvalSearch ||
                approvalStatusFilter !== 'ALL' ||
                approvalRiskFilter !== 'ALL') && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={resetApprovalFilters}
                >
                  <RotateCcw size={13} /> Reset Filters
                </button>
              )}
            </div>

            <div className="card-body">
              <div className="filter-bar">
                <div className="search-input-wrap">
                  <Search size={15} className="search-input-icon" />
                  <input
                    type="text"
                    className="input"
                    value={approvalSearch}
                    onChange={(e) => setApprovalSearch(e.target.value)}
                    placeholder="Search request ID, agent, tool, resource, policy..."
                    aria-label="Search approval requests"
                  />
                </div>

                <select
                  className="select"
                  value={approvalStatusFilter}
                  onChange={(e) =>
                    setApprovalStatusFilter(e.target.value as 'ALL' | ApprovalStatus)
                  }
                  aria-label="Filter by approval status"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PENDING">Pending</option>
                  <option value="APPROVED">Approved</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="EXPIRED">Expired</option>
                </select>

                <select
                  className="select"
                  value={approvalRiskFilter}
                  onChange={(e) =>
                    setApprovalRiskFilter(e.target.value as 'ALL' | SeverityLevel)
                  }
                  aria-label="Filter by risk level"
                >
                  <option value="ALL">All Risk Levels</option>
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>
              </div>

              <DataTable
                columns={approvalColumns}
                rows={filteredApprovals}
                rowKey={(row) => row.id}
                pageSize={5}
                onRowClick={(row) => setSelectedApprovalId(row.id)}
                emptyTitle="No matching approval requests"
                emptyDescription="Adjust your search query, status, or risk filters."
                emptyAction={
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={resetApprovalFilters}
                  >
                    Reset Filters
                  </button>
                }
                renderMobileCard={(row) => (
                  <div className="mobile-data-card">
                    <div className="mobile-data-card-header">
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
                          {row.id}
                        </span>
                        <SeverityBadge severity={row.riskLevel} />
                        <ApprovalStatusBadge status={row.status} />
                      </div>
                      <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {formatShortTime(row.timestamp)}
                      </span>
                    </div>

                    <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{row.requestedAction}</div>

                    <div className="mobile-data-card-grid">
                      <div>
                        <div className="mobile-data-field-label">Agent</div>
                        <div>
                          {row.agentName} ({row.agentId})
                        </div>
                      </div>
                      <div>
                        <div className="mobile-data-field-label">Tool</div>
                        <div className="mono">{row.toolName}</div>
                      </div>
                      <div>
                        <div className="mobile-data-field-label">Policy</div>
                        <div className="mono">{row.relatedPolicyId}</div>
                      </div>
                      <div>
                        <div className="mobile-data-field-label">Expiry</div>
                        <div>{row.expirySummary}</div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setSelectedApprovalId(row.id)}
                      >
                        <Eye size={13} /> Details
                      </button>
                      {row.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            onClick={() => setConfirmState({ request: row, decision: 'APPROVED' })}
                          >
                            <Check size={13} /> Approve
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => setConfirmState({ request: row, decision: 'REJECTED' })}
                          >
                            <X size={13} /> Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              />
            </div>
          </section>

          {/* Approval Decision History */}
          <section className="card" aria-label="Approval Decision History">
            <div className="card-header">
              <div className="card-title-wrap">
                <div className="card-title">Approval History ({historyApprovals.length})</div>
                <div className="card-subtitle">
                  Completed human approvals, rejections, and expired fail-closed gates
                </div>
              </div>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {historyApprovals.length === 0 ? (
                <EmptyState
                  title="No historical approval decisions yet"
                  description="Approve or reject a pending request to append its entry here."
                />
              ) : (
                historyApprovals.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedApprovalId(item.id)}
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
                      textAlign: 'left',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--accent-primary)' }}>
                          {item.id}
                        </span>
                        <strong style={{ fontSize: '0.86rem' }}>{item.requestedAction}</strong>
                        <ApprovalStatusBadge status={item.status} />
                      </div>
                      <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                        Reviewer: {item.reviewedBy ?? 'N/A'} · Reason: {item.reviewerNote ?? item.expirySummary}
                      </div>
                    </div>
                    <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                      {item.reviewedAt ? formatShortTime(item.reviewedAt) : formatShortTime(item.expiresAt)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </section>
        </div>
      ) : (
        /* Audit Explorer & Tamper-Evident Integrity Demonstration */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Audit Integrity Summary & Controls */}
          <section className="card" aria-label="Audit Integrity Demonstration">
            <div className="card-header">
              <div className="card-title-wrap">
                <div className="card-title">
                  <ScrollText size={17} style={{ color: 'var(--accent-primary)' }} />
                  Tamper-Evident SHA-256 Audit Explorer
                </div>
                <div className="card-subtitle">
                  Controlled demonstration of hash-chained audit verification via browser Web Crypto API (not production immutable storage)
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
                    Table View
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleVerifyChain()}
                >
                  <ShieldCheck size={14} /> Verify Hash Chain
                </button>

                {dataMode === 'demo' && (!tamperSimulated ? (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      simulateAuditTamper();
                      setVerifyMessage(null);
                      pushToast({
                        title: 'Tampering simulated on sequence #2',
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
                        description: 'All demonstration hashes recomputed cleanly.',
                        tone: 'info',
                      });
                    }}
                  >
                    <RotateCcw size={14} /> Restore Valid Chain
                  </button>
                ))}
              </div>
            </div>

            <div className="card-body">
              <div className="kpi-4-grid" style={{ marginBottom: 14 }}>
                <MetricCard
                  label="Chained Records"
                  value={auditRecords.length}
                  subtitle="Sequential hash-linked events"
                  icon={ScrollText}
                  tone="cyan"
                />
                <MetricCard
                  label="Valid Hashes"
                  value={validAuditCount}
                  subtitle="Passed SHA-256 check"
                  icon={CheckCircle2}
                  tone="success"
                />
                <MetricCard
                  label="Tampered Records"
                  value={tamperedAuditCount}
                  subtitle={tamperSimulated ? 'Mutation simulated on seq #2' : 'Zero tampering detected'}
                  icon={AlertTriangle}
                  tone="critical"
                />
                <MetricCard
                  label="Audit Linked Approvals"
                  value={auditRecords.filter((r) => Boolean(r.relatedApprovalId)).length}
                  subtitle="Cross-referenced governance logs"
                  icon={Link2}
                  tone="violet"
                />
              </div>

              <div
                className="mono"
                style={{
                  padding: '8px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-inset)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.74rem',
                  color: 'var(--text-secondary)',
                  marginBottom: 12,
                }}
              >
                Hash Chain Formula: currentHash = SHA-256(sequence | timestamp | agentName | tool | action | decision | previousHash)
              </div>

              {verifyMessage && (
                <div
                  style={{
                    marginBottom: 14,
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-sm)',
                    border: `1px solid ${
                      verifyMessage.valid
                        ? 'var(--status-success-border)'
                        : 'var(--status-critical-border)'
                    }`,
                    background: verifyMessage.valid
                      ? 'var(--status-success-bg)'
                      : 'var(--status-critical-bg)',
                    color: verifyMessage.valid
                      ? 'var(--status-success)'
                      : 'var(--status-critical)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: '0.83rem',
                    fontWeight: 600,
                  }}
                  role="status"
                >
                  {verifyMessage.valid ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                  {verifyMessage.text}
                </div>
              )}

              {/* Audit Search & Filters */}
              <div className="filter-bar">
                <div className="search-input-wrap">
                  <Search size={15} className="search-input-icon" />
                  <input
                    type="text"
                    className="input"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Search event ID, agent, tool, action, policy, or hash..."
                    aria-label="Search audit records"
                  />
                </div>

                <select
                  className="select"
                  value={auditDecisionFilter}
                  onChange={(e) =>
                    setAuditDecisionFilter(e.target.value as 'ALL' | DecisionType)
                  }
                  aria-label="Filter audit records by decision"
                >
                  <option value="ALL">All Decisions</option>
                  <option value="ALLOW">ALLOW</option>
                  <option value="BLOCK">BLOCK</option>
                  <option value="REVIEW">REVIEW</option>
                </select>

                <select
                  className="select"
                  value={auditSeverityFilter}
                  onChange={(e) =>
                    setAuditSeverityFilter(e.target.value as 'ALL' | SeverityLevel)
                  }
                  aria-label="Filter audit records by severity"
                >
                  <option value="ALL">All Severities</option>
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>

                <select
                  className="select"
                  value={auditIntegrityFilter}
                  onChange={(e) =>
                    setAuditIntegrityFilter(
                      e.target.value as 'ALL' | 'VALID' | 'TAMPERED'
                    )
                  }
                  aria-label="Filter audit records by integrity status"
                >
                  <option value="ALL">All Integrity States</option>
                  <option value="VALID">VALID</option>
                  <option value="TAMPERED">TAMPERED</option>
                </select>

                {(auditSearch ||
                  auditDecisionFilter !== 'ALL' ||
                  auditSeverityFilter !== 'ALL' ||
                  auditIntegrityFilter !== 'ALL') && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={resetAuditFilters}
                  >
                    <RotateCcw size={13} /> Reset
                  </button>
                )}
              </div>

              {auditView === 'chain' ? (
                filteredAudits.length === 0 ? (
                  <EmptyState
                    title="No matching audit records"
                    description="Reset search or filter criteria to inspect the SHA-256 chain."
                    action={
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={resetAuditFilters}
                      >
                        Reset Filters
                      </button>
                    }
                  />
                ) : (
                  <div className="audit-chain-list">
                    {filteredAudits.map((rec) => (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() => setSelectedAuditId(rec.id)}
                        className={`audit-chain-node ${
                          rec.verificationStatus === 'TAMPERED' ? 'tampered' : ''
                        }`}
                        style={{ textAlign: 'left', width: '100%' }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            width: '100%',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className="badge badge-neutral">#{rec.sequence}</span>
                            <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
                              {rec.id}
                            </span>
                            <DecisionBadge decision={rec.decision} />
                            <SeverityBadge severity={rec.severity} />
                            {rec.verificationStatus === 'VALID' ? (
                              <StatusBadge variant="success">VALID</StatusBadge>
                            ) : (
                              <StatusBadge variant="critical">TAMPERED</StatusBadge>
                            )}
                            <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                              {rec.policyMatched}
                            </span>
                          </div>
                          <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                            {formatUtcTimestamp(rec.timestamp)}
                          </span>
                        </div>

                        <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                          <strong>{rec.agentName}</strong> ({rec.agentId}) ·{' '}
                          <code style={{ color: 'var(--accent-secondary)' }}>{rec.tool}</code> —{' '}
                          {rec.action}
                        </div>

                        <div className="hash-link-strip" style={{ width: '100%' }}>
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
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <DataTable
                  columns={auditColumns}
                  rows={filteredAudits}
                  rowKey={(r) => r.id}
                  pageSize={6}
                  onRowClick={(r) => setSelectedAuditId(r.id)}
                  emptyTitle="No matching audit records"
                  emptyDescription="Adjust decision, severity, integrity, or search filters."
                  emptyAction={
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={resetAuditFilters}
                    >
                      Reset Filters
                    </button>
                  }
                  renderMobileCard={(row) => (
                    <div className="mobile-data-card">
                      <div className="mobile-data-card-header">
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
                            {row.id}
                          </span>
                          <DecisionBadge decision={row.decision} />
                          <SeverityBadge severity={row.severity} />
                          <StatusBadge variant={row.verificationStatus === 'VALID' ? 'success' : 'critical'}>
                            {row.verificationStatus}
                          </StatusBadge>
                        </div>
                        <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          #{row.sequence}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>{row.action}</div>
                      <div className="mobile-data-card-grid">
                        <div>
                          <div className="mobile-data-field-label">Agent</div>
                          <div>{row.agentName}</div>
                        </div>
                        <div>
                          <div className="mobile-data-field-label">Tool / Policy</div>
                          <div className="mono">
                            {row.tool} ({row.policyMatched})
                          </div>
                        </div>
                        <div>
                          <div className="mobile-data-field-label">Prev Hash</div>
                          <div className="mono">{truncateHash(row.previousHash, 8, 6)}</div>
                        </div>
                        <div>
                          <div className="mobile-data-field-label">Curr Hash</div>
                          <div className="mono">{truncateHash(row.currentHash, 8, 6)}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setSelectedAuditId(row.id)}
                      >
                        <Eye size={13} /> Inspect Relationship &amp; Hashes
                      </button>
                    </div>
                  )}
                />
              )}
            </div>
          </section>
        </div>
      )}

      {/* Approval Detail Drawer */}
      <ApprovalDetailDrawer
        request={selectedApproval}
        agents={agents}
        auditRecords={auditRecords}
        onClose={() => setSelectedApprovalId(null)}
        onApprove={(req) => setConfirmState({ request: req, decision: 'APPROVED' })}
        onReject={(req) => setConfirmState({ request: req, decision: 'REJECTED' })}
        onInspectAuditRecord={(rec) => {
          setSelectedApprovalId(null);
          setSection('audit');
          setSelectedAuditId(rec.id);
        }}
      />

      {/* Audit Detail Drawer */}
      <AuditDetailDrawer
        record={selectedAudit}
        agents={agents}
        policies={policies}
        approvals={approvals}
        threats={threats}
        events={events}
        onClose={() => setSelectedAuditId(null)}
        onInspectApproval={(req) => {
          setSelectedAuditId(null);
          setSection('approvals');
          setSelectedApprovalId(req.id);
        }}
      />

      {/* Confirmation Dialog (Mandatory Decision Reason) */}
      <ConfirmDialog
        open={confirmState !== null}
        title={
          confirmState?.decision === 'APPROVED'
            ? `Approve ${confirmState.request.id}?`
            : `Reject ${confirmState?.request.id}?`
        }
        description={
          confirmState
            ? `${confirmState.request.agentName} (${confirmState.request.agentId}) requested: "${confirmState.request.requestedAction}" on ${confirmState.request.targetResource}.`
            : ''
        }
        confirmLabel={confirmState?.decision === 'APPROVED' ? 'Confirm Approval' : 'Confirm Rejection'}
        tone={confirmState?.decision === 'APPROVED' ? 'success' : 'danger'}
        requireNote
        noteLabel="Mandatory Decision Reason (Recorded in Audit Chain)"
        notePlaceholder="Enter governance rationale (minimum 5 characters)..."
        onCancel={() => setConfirmState(null)}
        onConfirm={(note) => void handleConfirmApproval(note)}
      />
    </div>
  );
};
