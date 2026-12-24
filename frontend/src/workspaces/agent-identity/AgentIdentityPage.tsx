import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Ban,
  Bot,
  CheckCircle2,
  Edit3,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import type { AgentIdentity, AgentIdentityStatus, AgentStatus } from '@/types/domain';
import { formatShortTime, truncateHash } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import { MetricCard } from '@/components/cards/MetricCard';
import {
  AgentStatusBadge,
  IdentityStatusBadge,
  StatusBadge,
} from '@/components/badges/StatusBadge';
import { DataTable, type DataColumn } from '@/components/tables/DataTable';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { EmptyState } from '@/components/feedback/StateViews';
import {
  AgentRegistrationModal,
  type AgentRegistrationValues,
} from './AgentRegistrationModal';
import { AgentDetailDrawer } from './AgentDetailDrawer';

export const AgentIdentityPage: React.FC = () => {
  const {
    agents,
    events,
    auditRecords,
    isRefreshing,
    refreshDashboard,
    addAgent,
    updateAgent,
    setAgentOperationalStatus,
  } = useAppState();
  const { pushToast } = useToast();

  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [search, setSearch] = useState('');
  const [identityFilter, setIdentityFilter] = useState<'ALL' | AgentIdentityStatus>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AgentStatus>('ALL');

  const [selectedAgent, setSelectedAgent] = useState<AgentIdentity | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<AgentIdentity | null>(null);
  const [pendingStatusAction, setPendingStatusAction] = useState<{
    agent: AgentIdentity;
    targetStatus: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  } | null>(null);

  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const focusId = (location.state as { focusId?: string } | null)?.focusId;
    if (!focusId) return;
    const match = agents.find((a) => a.id === focusId);
    if (match) {
      setSelectedAgent(match);
    }
    void navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, agents, navigate]);

  const summary = useMemo(() => {
    const total = agents.length;
    const active = agents.filter((a) => a.status === 'ACTIVE').length;
    const verified = agents.filter((a) => a.identityStatus === 'VERIFIED').length;
    const suspended = agents.filter((a) => a.status === 'SUSPENDED').length;
    return { total, active, verified, suspended };
  }, [agents]);

  const filteredAgents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agents.filter((a) => {
      if (identityFilter !== 'ALL' && a.identityStatus !== identityFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.slug.toLowerCase().includes(q) ||
        a.owner.toLowerCase().includes(q)
      );
    });
  }, [agents, search, identityFilter, statusFilter]);

  const openCreateModal = () => {
    setEditingAgent(null);
    setFormOpen(true);
  };

  const openEditModal = (agent: AgentIdentity) => {
    setEditingAgent(agent);
    setFormOpen(true);
  };

  const handleSaveRegistration = (values: AgentRegistrationValues) => {
    const now = new Date().toISOString();
    const combinedModel = `${values.modelName} (${values.modelProvider})`;

    if (editingAgent) {
      const updated: AgentIdentity = {
        ...editingAgent,
        ...values,
        endpoint: values.endpoint || undefined,
        model: combinedModel,
        lastSeenAt: now,
      };
      updateAgent(updated);
      if (selectedAgent?.id === updated.id) setSelectedAgent(updated);
      pushToast({
        title: 'Demo agent updated',
        description: `${updated.name} metadata updated in session state.`,
        tone: 'success',
      });
    } else {
      const maxNum = agents.reduce((max, a) => {
        const m = /^agt-(\d+)$/.exec(a.id);
        return m ? Math.max(max, Number(m[1])) : max;
      }, agents.length);
      const created: AgentIdentity = {
        id: `agt-${String(maxNum + 1).padStart(2, '0')}`,
        slug: values.slug,
        name: values.name,
        owner: values.owner,
        department: values.department,
        modelProvider: values.modelProvider,
        modelName: values.modelName,
        model: combinedModel,
        endpoint: values.endpoint || undefined,
        purpose: values.purpose,
        status: 'PENDING_VERIFICATION',
        verificationMethod: values.verificationMethod,
        identityStatus: 'PENDING',
        identityVerified: false,
        identityFingerprint: `pending-demo-enrollment-${values.slug}`,
        riskTier: values.riskTier,
        assignedTools: values.assignedTools,
        requestedPermissions: values.requestedPermissions,
        permissionsSummary: values.permissionsSummary,
        requestsToday: 0,
        blockedToday: 0,
        createdAt: now,
        lastSeenAt: now,
        isDemo: true,
      };
      addAgent(created);
      pushToast({
        title: 'Demo agent registered (PENDING)',
        description: `${created.name} added to session state. No live cryptographic keys were issued.`,
        tone: 'info',
      });
    }
    setFormOpen(false);
  };

  const handleConfirmStatusChange = () => {
    if (!pendingStatusAction) return;
    const { agent, targetStatus } = pendingStatusAction;
    setAgentOperationalStatus(agent.id, targetStatus);
    if (selectedAgent?.id === agent.id) {
      setSelectedAgent((prev) =>
        prev ? { ...prev, status: targetStatus, lastSeenAt: new Date().toISOString() } : null
      );
    }
    pushToast({
      title: `Agent status updated to ${targetStatus}`,
      description: `${agent.name} (${agent.id}) updated in session demonstration state.`,
      tone: targetStatus === 'SUSPENDED' ? 'warning' : 'success',
    });
    setPendingStatusAction(null);
  };

  const resetFilters = () => {
    setSearch('');
    setIdentityFilter('ALL');
    setStatusFilter('ALL');
  };

  const columns: DataColumn<AgentIdentity>[] = [
    {
      key: 'name',
      header: 'Agent Name',
      sortable: true,
      sortAccessor: (row) => row.name,
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600 }}>{row.name}</div>
          <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            {row.slug}
          </div>
        </div>
      ),
    },
    {
      key: 'id',
      header: 'Agent ID',
      sortable: true,
      sortAccessor: (row) => row.id,
      render: (row) => (
        <span className="mono" style={{ fontWeight: 600, color: 'var(--accent-primary)' }}>
          {row.id}
        </span>
      ),
    },
    {
      key: 'owner',
      header: 'Owner',
      sortable: true,
      sortAccessor: (row) => row.owner,
      render: (row) => (
        <div>
          <div>{row.owner}</div>
          <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>{row.department}</div>
        </div>
      ),
    },
    {
      key: 'model',
      header: 'AI Model',
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.76rem' }}>
          {row.model}
        </span>
      ),
    },
    {
      key: 'identityType',
      header: 'Identity Type',
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--accent-secondary)' }}>
          {row.verificationMethod}
        </span>
      ),
    },
    {
      key: 'tools',
      header: 'Assigned Tools',
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.76rem' }}>
          {row.assignedTools.length} tools
        </span>
      ),
    },
    {
      key: 'identityStatus',
      header: 'Identity Status',
      sortable: true,
      sortAccessor: (row) => row.identityStatus,
      render: (row) => <IdentityStatusBadge status={row.identityStatus} />,
    },
    {
      key: 'status',
      header: 'Operational Status',
      sortable: true,
      sortAccessor: (row) => row.status,
      render: (row) => <AgentStatusBadge status={row.status} />,
    },
    {
      key: 'lastSeenAt',
      header: 'Last Activity',
      sortable: true,
      sortAccessor: (row) => new Date(row.lastSeenAt).getTime(),
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
          {formatShortTime(row.lastSeenAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div style={{ display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setSelectedAgent(row)}
          >
            Inspect
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label={`Edit ${row.name}`}
            onClick={() => openEditModal(row)}
          >
            <Edit3 size={14} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      {/* Page Header */}
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Agent Identity Studio</h1>
          <p className="workspace-subtitle">
            Register, verify and manage autonomous AI agent identities.
          </p>
          <div className="command-status-strip">
            <StatusBadge variant="info">DEMO DATA / SIMULATED ENVIRONMENT</StatusBadge>
          </div>
        </div>

        <div className="workspace-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              refreshDashboard();
              pushToast({
                title: 'Registry refreshed',
                description: 'Updated simulated agent registry view.',
                tone: 'info',
              });
            }}
            disabled={isRefreshing}
          >
            <RefreshCw size={15} />
            Refresh
          </button>

          <div className="tabs-bar" role="group" aria-label="Registry layout switcher">
            <button
              type="button"
              className={`tab-btn ${viewMode === 'table' ? 'active' : ''}`}
              onClick={() => setViewMode('table')}
            >
              <List size={13} style={{ marginRight: 5, verticalAlign: 'text-bottom' }} />
              Table
            </button>
            <button
              type="button"
              className={`tab-btn ${viewMode === 'cards' ? 'active' : ''}`}
              onClick={() => setViewMode('cards')}
            >
              <LayoutGrid size={13} style={{ marginRight: 5, verticalAlign: 'text-bottom' }} />
              Cards
            </button>
          </div>

          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={16} /> Register New Agent
          </button>
        </div>
      </div>

      <DemoBanner
        tag="DEMO DATA / SIMULATED ENVIRONMENT"
        message="Displayed agent identities, verification statuses, and tool bindings are centralized demonstration fixtures. No live external agents or cryptographic CAs are connected."
      />

      {/* 4 Summary Cards */}
      <div className="kpi-4-grid">
        <MetricCard
          label="Total Registered Agents"
          value={summary.total}
          subtitle="Identities in demo registry"
          icon={Bot}
          tone="cyan"
        />
        <MetricCard
          label="Active Agents"
          value={summary.active}
          subtitle="Permitted for policy evaluation"
          icon={CheckCircle2}
          tone="success"
        />
        <MetricCard
          label="Verified Identities"
          value={summary.verified}
          subtitle="Simulated verification complete"
          icon={ShieldCheck}
          tone="default"
        />
        <MetricCard
          label="Suspended Agents"
          value={summary.suspended}
          subtitle="Blocked pending security review"
          icon={Ban}
          tone="critical"
        />
      </div>

      {/* Filters */}
      <div className="filter-bar">
        <div className="search-input-wrap">
          <Search size={15} className="search-input-icon" />
          <input
            type="text"
            className="input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by agent name or ID..."
            aria-label="Search by agent name or ID"
          />
        </div>

        <select
          className="select"
          value={identityFilter}
          onChange={(e) => setIdentityFilter(e.target.value as 'ALL' | AgentIdentityStatus)}
          aria-label="Filter by identity status"
        >
          <option value="ALL">All Identity Statuses</option>
          <option value="VERIFIED">Verified (Demo)</option>
          <option value="PENDING">Pending</option>
          <option value="UNVERIFIED">Unverified</option>
        </select>

        <select
          className="select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | AgentStatus)}
          aria-label="Filter by operational status"
        >
          <option value="ALL">All Operational Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="SUSPENDED">Suspended</option>
          <option value="PENDING_VERIFICATION">Pending Verification</option>
        </select>
      </div>

      {/* Registry Table or Cards */}
      {viewMode === 'table' ? (
        <div className="card">
          <DataTable
            columns={columns}
            rows={filteredAgents}
            rowKey={(r) => r.id}
            pageSize={6}
            loading={isRefreshing}
            onRowClick={(row) => setSelectedAgent(row)}
            emptyTitle="No agents match your search or filters"
            emptyDescription="Clear active filters or register a new demonstration AI agent."
            emptyAction={
              <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
                Reset Filters
              </button>
            }
            renderMobileCard={(row) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{row.name}</div>
                    <div className="mono" style={{ fontSize: '0.73rem', color: 'var(--accent-primary)' }}>
                      {row.id} · {row.slug}
                    </div>
                  </div>
                  <AgentStatusBadge status={row.status} />
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <IdentityStatusBadge status={row.identityStatus} />
                  <StatusBadge variant="neutral">{row.verificationMethod}</StatusBadge>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Owner: {row.owner} · <span className="mono">{row.model}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 }}>
                  <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {row.assignedTools.length} tools · {formatShortTime(row.lastSeenAt)}
                  </span>
                  <div style={{ display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => openEditModal(row)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setSelectedAgent(row)}
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              </div>
            )}
          />
        </div>
      ) : filteredAgents.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No agents match your search or filters"
            description="Clear active filters or register a new demonstration AI agent."
            action={
              <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
                Reset Filters
              </button>
            }
          />
        </div>
      ) : (
        <div className="agent-cards-grid">
          {filteredAgents.map((agent) => (
            <article
              key={agent.id}
              className="agent-identity-card"
              style={{
                borderTop: `3px solid ${
                  agent.status === 'SUSPENDED'
                    ? 'var(--status-critical)'
                    : agent.identityStatus === 'VERIFIED'
                      ? 'var(--accent-primary)'
                      : 'var(--status-warning)'
                }`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ fontSize: '0.98rem', fontWeight: 700 }}>{agent.name}</h2>
                  <div className="mono" style={{ fontSize: '0.73rem', color: 'var(--accent-primary)' }}>
                    {agent.id} · {agent.slug}
                  </div>
                </div>
                <AgentStatusBadge status={agent.status} />
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <IdentityStatusBadge status={agent.identityStatus} />
                <StatusBadge variant="neutral">{agent.verificationMethod}</StatusBadge>
              </div>

              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {agent.purpose}
              </p>

              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-inset)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.73rem',
                }}
              >
                <div style={{ color: 'var(--text-muted)', marginBottom: 2 }}>
                  Owner: <span style={{ color: 'var(--text-primary)' }}>{agent.owner}</span>
                </div>
                <div className="mono" style={{ color: 'var(--accent-secondary)' }}>
                  {agent.model}
                </div>
                <div className="mono" style={{ color: 'var(--text-muted)', marginTop: 2 }} title={agent.identityFingerprint}>
                  ID: {truncateHash(agent.identityFingerprint, 18, 8)}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.71rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 5 }}>
                  ASSIGNED TOOLS ({agent.assignedTools.length})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {agent.assignedTools.map((tool) => (
                    <span key={tool} className="badge badge-cyan">
                      {tool}
                    </span>
                  ))}
                </div>
              </div>

              <div
                style={{
                  marginTop: 'auto',
                  paddingTop: 10,
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                  Last: {formatShortTime(agent.lastSeenAt)}
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => openEditModal(agent)}
                  >
                    <Edit3 size={14} /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setSelectedAgent(agent)}
                  >
                    Inspect
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Detailed Agent Inspector Drawer */}
      <AgentDetailDrawer
        agent={selectedAgent}
        events={events}
        auditRecords={auditRecords}
        onClose={() => setSelectedAgent(null)}
        onEdit={(agent) => openEditModal(agent)}
        onRequestStatusChange={(agent, targetStatus) =>
          setPendingStatusAction({ agent, targetStatus })
        }
      />

      {/* Register / Edit Modal */}
      <AgentRegistrationModal
        open={formOpen}
        editingAgent={editingAgent}
        onClose={() => setFormOpen(false)}
        onSave={handleSaveRegistration}
      />

      {/* Activate / Deactivate / Suspend Confirmation */}
      <ConfirmDialog
        open={pendingStatusAction !== null}
        title={
          pendingStatusAction
            ? `${pendingStatusAction.targetStatus === 'ACTIVE' ? 'Activate' : pendingStatusAction.targetStatus === 'SUSPENDED' ? 'Suspend' : 'Deactivate'} ${pendingStatusAction.agent.name}?`
            : 'Confirm Status Change'
        }
        description={
          pendingStatusAction?.targetStatus === 'SUSPENDED'
            ? 'Suspending this demonstration agent marks it blocked for all simulated gateway evaluations until reactivated.'
            : pendingStatusAction?.targetStatus === 'INACTIVE'
              ? 'Deactivating this demonstration agent pauses its simulated session status.'
              : 'Activating this demonstration agent restores its simulated ACTIVE operational status.'
        }
        confirmLabel={
          pendingStatusAction?.targetStatus === 'ACTIVE'
            ? 'Activate Agent'
            : pendingStatusAction?.targetStatus === 'SUSPENDED'
              ? 'Suspend Agent'
              : 'Deactivate Agent'
        }
        tone={
          pendingStatusAction?.targetStatus === 'ACTIVE'
            ? 'success'
            : pendingStatusAction?.targetStatus === 'SUSPENDED'
              ? 'danger'
              : 'primary'
        }
        onCancel={() => setPendingStatusAction(null)}
        onConfirm={handleConfirmStatusChange}
      />
    </div>
  );
};
