import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  FileCheck2,
  History,
  Plus,
  RefreshCw,
  Search,
  ShieldBan,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import type { DecisionType, PolicyCategory, SecurityPolicy } from '@/types/domain';
import { formatShortTime, formatUtcTimestamp } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import { MetricCard } from '@/components/cards/MetricCard';
import { DecisionBadge, StatusBadge } from '@/components/badges/StatusBadge';
import { DataTable, type DataColumn } from '@/components/tables/DataTable';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { POLICY_CATEGORY_LABELS } from './policyConstants';
import { PolicyEditorModal, type PolicyFormValues } from './PolicyEditorModal';
import { PolicyDetailDrawer } from './PolicyDetailDrawer';
import { PolicyTestingPlayground } from './PolicyTestingPlayground';

export const PolicyStudioPage: React.FC = () => {
  const {
    agents,
    events,
    policies,
    policyHistory,
    isRefreshing,
    refreshDashboard,
    addPolicy,
    updatePolicy,
    togglePolicyEnabled,
    deletePolicy,
    duplicatePolicy,
  } = useAppState();
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState<'registry' | 'history'>('registry');
  const [search, setSearch] = useState('');
  const [decisionFilter, setDecisionFilter] = useState<'ALL' | DecisionType>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | PolicyCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ENABLED' | 'DISABLED'>('ALL');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<SecurityPolicy | null>(null);
  const [selectedPolicy, setSelectedPolicy] = useState<SecurityPolicy | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SecurityPolicy | null>(null);

  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const focusId = (location.state as { focusId?: string } | null)?.focusId;
    if (!focusId) return;
    const match = policies.find((p) => p.id === focusId);
    if (match) {
      setActiveTab('registry');
      setSelectedPolicy(match);
    }
    void navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, policies, navigate]);

  const overview = useMemo(() => {
    const total = policies.length;
    const active = policies.filter((p) => p.enabled).length;
    const allow = policies.filter((p) => p.decision === 'ALLOW').length;
    const block = policies.filter((p) => p.decision === 'BLOCK').length;
    const review = policies.filter((p) => p.decision === 'REVIEW').length;
    return { total, active, allow, block, review };
  }, [policies]);

  const filteredPolicies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...policies]
      .sort((a, b) => a.priority - b.priority)
      .filter((p) => {
        if (decisionFilter !== 'ALL' && p.decision !== decisionFilter) return false;
        if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
        if (statusFilter === 'ENABLED' && !p.enabled) return false;
        if (statusFilter === 'DISABLED' && p.enabled) return false;
        if (!q) return true;
        return (
          p.id.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.targetAgents.toLowerCase().includes(q) ||
          p.toolPattern.toLowerCase().includes(q)
        );
      });
  }, [policies, search, decisionFilter, categoryFilter, statusFilter]);

  const resetFilters = () => {
    setSearch('');
    setDecisionFilter('ALL');
    setCategoryFilter('ALL');
    setStatusFilter('ALL');
  };

  const openCreateModal = () => {
    setEditingPolicy(null);
    setEditorOpen(true);
  };

  const openEditModal = (policy: SecurityPolicy) => {
    setEditingPolicy(policy);
    setEditorOpen(true);
  };

  const handleSavePolicy = (values: PolicyFormValues) => {
    const now = new Date().toISOString();
    if (editingPolicy) {
      const next: SecurityPolicy = {
        ...editingPolicy,
        ...values,
        updatedAt: now,
      };
      updatePolicy(next);
      if (selectedPolicy?.id === next.id) {
        setSelectedPolicy({ ...next, version: editingPolicy.version + 1 });
      }
      pushToast({
        title: 'Policy updated',
        description: `${next.id} (${next.name}) updated to v${editingPolicy.version + 1}.`,
        tone: 'success',
      });
    } else {
      const maxNum = policies.reduce((max, p) => {
        const m = /^pol-(\d+)$/.exec(p.id);
        return m ? Math.max(max, Number(m[1])) : max;
      }, policies.length);

      const created: SecurityPolicy = {
        id: `pol-${String(maxNum + 1).padStart(3, '0')}`,
        ...values,
        version: 1,
        updatedAt: now,
        author: 'Baire Gowda',
        isDemo: true,
      };
      addPolicy(created);
      pushToast({
        title: 'Policy created',
        description: `${created.id} (${created.decision}) added at priority ${created.priority}.`,
        tone: 'success',
      });
    }
    setEditorOpen(false);
  };

  const handleDuplicate = (policy: SecurityPolicy) => {
    const copy = duplicatePolicy(policy.id);
    if (copy) {
      pushToast({
        title: 'Policy duplicated',
        description: `Created ${copy.id} (${copy.name}) in disabled state for review.`,
        tone: 'info',
      });
    }
  };

  const handleToggleEnabled = (policy: SecurityPolicy) => {
    togglePolicyEnabled(policy.id);
    if (selectedPolicy?.id === policy.id) {
      setSelectedPolicy((prev) => (prev ? { ...prev, enabled: !prev.enabled } : null));
    }
    pushToast({
      title: policy.enabled ? `${policy.id} disabled` : `${policy.id} enabled`,
      description: 'Updated demonstration policy enforcement state.',
      tone: 'info',
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    deletePolicy(deleteTarget.id);
    if (selectedPolicy?.id === deleteTarget.id) {
      setSelectedPolicy(null);
    }
    pushToast({
      title: `Deleted ${deleteTarget.id}`,
      description: `${deleteTarget.name} removed from demonstration registry.`,
      tone: 'warning',
    });
    setDeleteTarget(null);
  };

  const columns: DataColumn<SecurityPolicy>[] = [
    {
      key: 'id',
      header: 'Policy ID',
      sortable: true,
      sortAccessor: (row) => row.id,
      render: (row) => (
        <span className="mono" style={{ fontWeight: 600, color: 'var(--accent-primary)' }}>
          {row.id}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Policy Name',
      sortable: true,
      sortAccessor: (row) => row.name,
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600 }}>{row.name}</div>
          <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            {row.toolPattern}
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      sortable: true,
      sortAccessor: (row) => POLICY_CATEGORY_LABELS[row.category],
      render: (row) => (
        <StatusBadge variant="neutral">{POLICY_CATEGORY_LABELS[row.category]}</StatusBadge>
      ),
    },
    {
      key: 'priority',
      header: 'Priority',
      sortable: true,
      sortAccessor: (row) => row.priority,
      render: (row) => <span className="mono">P{row.priority}</span>,
    },
    {
      key: 'targetAgents',
      header: 'Target Agent',
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--accent-secondary)' }}>
          {row.targetAgents}
        </span>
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
      key: 'status',
      header: 'Status',
      sortable: true,
      sortAccessor: (row) => (row.enabled ? 'ENABLED' : 'DISABLED'),
      render: (row) => (
        <div
          style={{ display: 'flex', alignItems: 'center', gap: 7 }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="switch"
            aria-checked={row.enabled}
            aria-label={`Toggle ${row.name}`}
            className="switch-btn"
            onClick={() => handleToggleEnabled(row)}
          >
            <span className="switch-thumb" />
          </button>
          <span style={{ fontSize: '0.74rem', color: row.enabled ? 'var(--status-success)' : 'var(--text-muted)' }}>
            {row.enabled ? 'Active' : 'Disabled'}
          </span>
        </div>
      ),
    },
    {
      key: 'updatedAt',
      header: 'Last Updated',
      sortable: true,
      sortAccessor: (row) => new Date(row.updatedAt).getTime(),
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
          {formatShortTime(row.updatedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setSelectedPolicy(row)}
          >
            Details
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label={`Edit ${row.name}`}
            title="Edit policy"
            onClick={() => openEditModal(row)}
          >
            <Edit3 size={14} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label={`Duplicate ${row.name}`}
            title="Duplicate policy"
            onClick={() => handleDuplicate(row)}
          >
            <Copy size={14} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label={`Delete ${row.name}`}
            title="Delete policy"
            onClick={() => setDeleteTarget(row)}
            style={{ color: 'var(--status-critical)' }}
          >
            <Trash2 size={14} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      {/* Header */}
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Policy Enforcement Studio</h1>
          <p className="workspace-subtitle">
            Configure, prioritize, inspect, and test runtime authorization policies across autonomous AI agents.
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
                title: 'Policy registry refreshed',
                description: 'Updated demonstration policy view.',
                tone: 'info',
              });
            }}
            disabled={isRefreshing}
          >
            <RefreshCw size={15} /> Refresh
          </button>

          <div className="tabs-bar" role="group" aria-label="Policy view tabs">
            <button
              type="button"
              className={`tab-btn ${activeTab === 'registry' ? 'active' : ''}`}
              onClick={() => setActiveTab('registry')}
            >
              Registry ({policies.length})
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
              onClick={() => setActiveTab('history')}
            >
              <History size={13} style={{ marginRight: 4, verticalAlign: 'text-bottom' }} />
              History ({policyHistory.length})
            </button>
          </div>

          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={16} /> Create Policy
          </button>
        </div>
      </div>

      <DemoBanner
        tag="DEMO DATA / SIMULATED ENVIRONMENT"
        message="Policies and evaluation traces below run against centralized frontend fixtures. Live runtime policy enforcement will execute in the upcoming FastAPI gateway."
      />

      {/* 1. Policy Overview (5 KPI Cards) */}
      <div className="kpi-5-grid">
        <MetricCard
          label="Total Policies"
          value={overview.total}
          subtitle="Configured demo rules"
          icon={FileCheck2}
          tone="cyan"
        />
        <MetricCard
          label="Active Policies"
          value={overview.active}
          subtitle="Enabled for evaluation"
          icon={ShieldCheck}
          tone="violet"
        />
        <MetricCard
          label="ALLOW Rules"
          value={overview.allow}
          subtitle="Permitted scopes"
          icon={CheckCircle2}
          tone="success"
        />
        <MetricCard
          label="BLOCK Rules"
          value={overview.block}
          subtitle="Hard deny safeguards"
          icon={ShieldBan}
          tone="critical"
        />
        <MetricCard
          label="REVIEW Rules"
          value={overview.review}
          subtitle="Human approval gates"
          icon={Clock}
          tone="warning"
        />
      </div>

      {/* 2. Policy Registry / History + 4. Testing Playground */}
      <div className="studio-split">
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <FileCheck2 size={17} style={{ color: 'var(--accent-primary)' }} />
                {activeTab === 'registry' ? 'Policy Registry' : 'Policy Change History'}
              </div>
              <div className="card-subtitle">
                {activeTab === 'registry'
                  ? 'Evaluated in ascending priority order (lower number = higher precedence)'
                  : 'Audit trail of policy creations, edits, toggles, and deletions'}
              </div>
            </div>
          </div>

          {activeTab === 'registry' ? (
            <>
              <div className="card-body" style={{ paddingBottom: 0 }}>
                <div className="filter-bar">
                  <div className="search-input-wrap">
                    <Search size={15} className="search-input-icon" />
                    <input
                      type="text"
                      className="input"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search ID, policy name, agent, tool..."
                      aria-label="Search policies"
                    />
                  </div>

                  <select
                    className="select"
                    value={decisionFilter}
                    onChange={(e) => setDecisionFilter(e.target.value as 'ALL' | DecisionType)}
                    aria-label="Filter by decision"
                  >
                    <option value="ALL">All Decisions</option>
                    <option value="ALLOW">ALLOW</option>
                    <option value="BLOCK">BLOCK</option>
                    <option value="REVIEW">REVIEW</option>
                  </select>

                  <select
                    className="select"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | PolicyCategory)}
                    aria-label="Filter by category"
                  >
                    <option value="ALL">All Categories</option>
                    {Object.entries(POLICY_CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>

                  <select
                    className="select"
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as 'ALL' | 'ENABLED' | 'DISABLED')
                    }
                    aria-label="Filter by status"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="ENABLED">Enabled</option>
                    <option value="DISABLED">Disabled</option>
                  </select>
                </div>
              </div>

              <DataTable
                columns={columns}
                rows={filteredPolicies}
                rowKey={(r) => r.id}
                pageSize={6}
                loading={isRefreshing}
                onRowClick={(row) => setSelectedPolicy(row)}
                emptyTitle="No policies match your filters"
                emptyDescription="Clear active search/filters or create a new demonstration policy."
                emptyAction={
                  <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
                    Reset Filters
                  </button>
                }
                renderMobileCard={(row) => (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div>
                        <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--accent-primary)', fontWeight: 700 }}>
                          {row.id} · P{row.priority}
                        </div>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{row.name}</div>
                      </div>
                      <DecisionBadge decision={row.decision} />
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <StatusBadge variant="neutral">{POLICY_CATEGORY_LABELS[row.category]}</StatusBadge>
                      <StatusBadge variant={row.enabled ? 'success' : 'neutral'}>
                        {row.enabled ? 'ENABLED' : 'DISABLED'}
                      </StatusBadge>
                    </div>
                    <div className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                      Target: {row.targetAgents} · {row.toolPattern}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 }} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setSelectedPolicy(row)}
                      >
                        Details
                      </button>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEditModal(row)} aria-label={`Edit ${row.name}`}>
                          <Edit3 size={14} />
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleDuplicate(row)} aria-label={`Duplicate ${row.name}`}>
                          <Copy size={14} />
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeleteTarget(row)} aria-label={`Delete ${row.name}`} style={{ color: 'var(--status-critical)' }}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              />
            </>
          ) : (
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {policyHistory.map((h) => (
                <div
                  key={h.id}
                  style={{
                    padding: '11px 13px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.86rem' }}>
                      <span className="mono" style={{ color: 'var(--accent-primary)', marginRight: 6 }}>
                        {h.policyId}
                      </span>
                      {h.policyName}
                    </strong>
                    <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {formatUtcTimestamp(h.timestamp)}
                    </span>
                  </div>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                    {h.changeSummary}
                  </p>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 4 }}>
                    Author: {h.changedBy}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Policy Testing Playground */}
        <PolicyTestingPlayground agents={agents} policies={policies} />
      </div>

      {/* 5. Policy Details Drawer */}
      <PolicyDetailDrawer
        policy={selectedPolicy}
        events={events}
        policyHistory={policyHistory}
        onClose={() => setSelectedPolicy(null)}
        onEdit={(pol) => openEditModal(pol)}
        onDuplicate={handleDuplicate}
        onToggleEnabled={handleToggleEnabled}
        onRequestDelete={(pol) => setDeleteTarget(pol)}
      />

      {/* 3. Create / Edit Policy Modal */}
      <PolicyEditorModal
        open={editorOpen}
        editingPolicy={editingPolicy}
        onClose={() => setEditorOpen(false)}
        onSave={handleSavePolicy}
      />

      {/* 6. Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteTarget ? `Delete ${deleteTarget.id}?` : 'Delete Policy'}
        description={
          deleteTarget
            ? `Remove "${deleteTarget.name}" from the demonstration policy registry? This action updates session state and appends a removal entry to policy history.`
            : ''
        }
        confirmLabel="Delete Policy"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
