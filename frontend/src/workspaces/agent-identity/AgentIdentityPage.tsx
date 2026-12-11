import React, { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Bot,
  CheckCircle2,
  Edit3,
  KeyRound,
  LayoutGrid,
  List,
  Plus,
  Power,
  Search,
  ShieldCheck,
  ShieldOff,
  Wrench,
} from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import type { AgentIdentity, AgentStatus } from '@/types/domain';
import { formatUtcTimestamp, truncateHash } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import { AgentStatusBadge, StatusBadge } from '@/components/badges/StatusBadge';
import { DataTable, type DataColumn } from '@/components/tables/DataTable';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { EmptyState } from '@/components/feedback/StateViews';

const AVAILABLE_TOOLS = [
  'web_search',
  'kb_public_lookup',
  'hr_kb_search',
  'read_cost_ledger',
  'export_csv_report',
  'git_diff_read',
  'static_analyzer',
  'pr_comment_post',
  'siem_query',
  'read_audit_logs',
  'quarantine_session_request',
  'send_internal_email',
  'sql_readonly_query',
];

const agentSchema = z.object({
  name: z.string().min(3, 'Agent name must be at least 3 characters'),
  slug: z
    .string()
    .min(3, 'Slug must be at least 3 characters')
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens'),
  owner: z.string().min(3, 'Owner name is required'),
  department: z.string().min(2, 'Department is required'),
  model: z.string().min(2, 'Model identifier is required'),
  purpose: z.string().min(10, 'Describe the agent purpose (min 10 chars)'),
  verificationMethod: z.enum(['SPIFFE_X509', 'ED25519_KEY', 'SIGNED_JWT']),
  riskTier: z.enum(['LOW', 'MODERATE', 'HIGH', 'CRITICAL']),
  assignedTools: z.array(z.string()).min(1, 'Assign at least one permitted tool'),
  permissionsSummary: z.string().min(8, 'Provide a concise permission summary'),
});

type AgentFormValues = z.infer<typeof agentSchema>;

export const AgentIdentityPage: React.FC = () => {
  const { agents, addAgent, updateAgent, toggleAgentStatus } = useAppState();
  const { pushToast } = useToast();

  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AgentStatus>('ALL');
  const [riskFilter, setRiskFilter] = useState<'ALL' | AgentIdentity['riskTier']>('ALL');

  const [selectedAgent, setSelectedAgent] = useState<AgentIdentity | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<AgentIdentity | null>(null);
  const [confirmToggleAgent, setConfirmToggleAgent] = useState<AgentIdentity | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<AgentFormValues>({
    resolver: zodResolver(agentSchema),
    defaultValues: {
      name: '',
      slug: '',
      owner: '',
      department: '',
      model: 'llama3.2:latest (Ollama)',
      purpose: '',
      verificationMethod: 'ED25519_KEY',
      riskTier: 'MODERATE',
      assignedTools: ['web_search'],
      permissionsSummary: '',
    },
  });

  const selectedTools = watch('assignedTools') ?? [];

  const filteredAgents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agents.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (riskFilter !== 'ALL' && a.riskTier !== riskFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.slug.toLowerCase().includes(q) ||
        a.owner.toLowerCase().includes(q) ||
        a.model.toLowerCase().includes(q)
      );
    });
  }, [agents, search, statusFilter, riskFilter]);

  const openCreateModal = () => {
    setEditingAgent(null);
    reset({
      name: '',
      slug: '',
      owner: '',
      department: '',
      model: 'llama3.2:latest (Ollama)',
      purpose: '',
      verificationMethod: 'ED25519_KEY',
      riskTier: 'MODERATE',
      assignedTools: ['web_search'],
      permissionsSummary: '',
    });
    setFormOpen(true);
  };

  const openEditModal = (agent: AgentIdentity) => {
    setEditingAgent(agent);
    reset({
      name: agent.name,
      slug: agent.slug,
      owner: agent.owner,
      department: agent.department,
      model: agent.model,
      purpose: agent.purpose,
      verificationMethod: agent.verificationMethod,
      riskTier: agent.riskTier,
      assignedTools: agent.assignedTools,
      permissionsSummary: agent.permissionsSummary,
    });
    setFormOpen(true);
  };

  const onSubmit = (values: AgentFormValues) => {
    const now = new Date().toISOString();
    if (editingAgent) {
      const updated: AgentIdentity = {
        ...editingAgent,
        ...values,
        lastSeenAt: now,
      };
      updateAgent(updated);
      if (selectedAgent?.id === updated.id) setSelectedAgent(updated);
      pushToast({
        title: 'Agent identity updated',
        description: `${updated.name} configuration saved to session registry.`,
        tone: 'success',
      });
    } else {
      const fingerprintPrefix =
        values.verificationMethod === 'SPIFFE_X509'
          ? `spiffe://agentshield.local/ns/default/sa/${values.slug}`
          : values.verificationMethod === 'ED25519_KEY'
            ? `ed25519:${Math.random().toString(16).slice(2, 18)}`
            : `jwt:kid-${values.slug}#${Math.random().toString(16).slice(2, 6)}`;

      const created: AgentIdentity = {
        id: `agt-${String(agents.length + 1).padStart(2, '0')}`,
        ...values,
        status: 'ACTIVE',
        identityVerified: true,
        identityFingerprint: fingerprintPrefix,
        requestsToday: 0,
        blockedToday: 0,
        createdAt: now,
        lastSeenAt: now,
        isDemo: true,
      };
      addAgent(created);
      pushToast({
        title: 'Agent registered',
        description: `${created.name} enrolled in demonstration identity registry.`,
        tone: 'success',
      });
    }
    setFormOpen(false);
  };

  const toggleToolSelection = (tool: string) => {
    const next = selectedTools.includes(tool)
      ? selectedTools.filter((t) => t !== tool)
      : [...selectedTools, tool];
    setValue('assignedTools', next, { shouldValidate: true });
  };

  const columns: DataColumn<AgentIdentity>[] = [
    {
      key: 'name',
      header: 'Agent Identity',
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600 }}>{row.name}</div>
          <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
            {row.slug}
          </div>
        </div>
      ),
    },
    {
      key: 'owner',
      header: 'Owner',
      render: (row) => (
        <div>
          <div>{row.owner}</div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{row.department}</div>
        </div>
      ),
    },
    {
      key: 'model',
      header: 'Model',
      render: (row) => <span className="mono" style={{ fontSize: '0.78rem' }}>{row.model}</span>,
    },
    {
      key: 'verification',
      header: 'Identity AuthN',
      render: (row) =>
        row.identityVerified ? (
          <StatusBadge variant="success">
            <ShieldCheck size={12} /> {row.verificationMethod}
          </StatusBadge>
        ) : (
          <StatusBadge variant="critical">
            <ShieldOff size={12} /> UNVERIFIED
          </StatusBadge>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <AgentStatusBadge status={row.status} />,
    },
    {
      key: 'tools',
      header: 'Tools',
      render: (row) => <span className="mono">{row.assignedTools.length} bound</span>,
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
            Details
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
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Agent Identity Studio</h1>
          <p className="workspace-subtitle">
            Register autonomous AI agents, verify cryptographic identities, inspect bound tools, and control activation state.
          </p>
        </div>
        <div className="workspace-actions">
          <div className="tabs-bar" role="group" aria-label="Agent display mode">
            <button
              type="button"
              className={`tab-btn ${viewMode === 'cards' ? 'active' : ''}`}
              onClick={() => setViewMode('cards')}
            >
              <LayoutGrid size={13} style={{ marginRight: 5, verticalAlign: 'text-bottom' }} />
              Identity Cards
            </button>
            <button
              type="button"
              className={`tab-btn ${viewMode === 'table' ? 'active' : ''}`}
              onClick={() => setViewMode('table')}
            >
              <List size={13} style={{ marginRight: 5, verticalAlign: 'text-bottom' }} />
              Registry Table
            </button>
          </div>
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={16} /> Register Agent
          </button>
        </div>
      </div>

      <DemoBanner message="Registered agents and cryptographic fingerprints are session-local demonstration records prepared for FastAPI PostgreSQL persistence." />

      <div className="filter-bar">
        <div className="search-input-wrap">
          <Search size={15} className="search-input-icon" />
          <input
            type="text"
            className="input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search agents, slugs, owners, models..."
            aria-label="Search registered agents"
          />
        </div>

        <select
          className="select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | AgentStatus)}
          aria-label="Filter by agent status"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PENDING_VERIFICATION">Pending Verification</option>
          <option value="INACTIVE">Inactive</option>
        </select>

        <select
          className="select"
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value as 'ALL' | AgentIdentity['riskTier'])}
          aria-label="Filter by risk tier"
        >
          <option value="ALL">All Risk Tiers</option>
          <option value="LOW">Low Risk</option>
          <option value="MODERATE">Moderate Risk</option>
          <option value="HIGH">High Risk</option>
          <option value="CRITICAL">Critical Risk</option>
        </select>
      </div>

      {viewMode === 'cards' ? (
        filteredAgents.length === 0 ? (
          <div className="card">
            <EmptyState
              title="No agents match your filters"
              description="Reset the search bar or register a new AI agent identity."
            />
          </div>
        ) : (
          <div className="agent-cards-grid">
            {filteredAgents.map((agent) => {
              const riskTone =
                agent.riskTier === 'CRITICAL'
                  ? 'critical'
                  : agent.riskTier === 'HIGH'
                    ? 'warning'
                    : agent.riskTier === 'MODERATE'
                      ? 'info'
                      : 'neutral';
              return (
                <article
                  key={agent.id}
                  className="agent-identity-card"
                  style={{
                    borderTop: `3px solid ${
                      agent.identityVerified ? 'var(--accent-primary)' : 'var(--status-critical)'
                    }`,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <h2 style={{ fontSize: '0.98rem', fontWeight: 700 }}>{agent.name}</h2>
                      <div className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                        {agent.slug}
                      </div>
                    </div>
                    <AgentStatusBadge status={agent.status} />
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {agent.identityVerified ? (
                      <StatusBadge variant="success">
                        <ShieldCheck size={11} /> {agent.verificationMethod}
                      </StatusBadge>
                    ) : (
                      <StatusBadge variant="critical">
                        <ShieldOff size={11} /> UNVERIFIED
                      </StatusBadge>
                    )}
                    <StatusBadge variant={riskTone}>RISK: {agent.riskTier}</StatusBadge>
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
                    <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 5 }}>
                      BOUND TOOLS ({agent.assignedTools.length})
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
                      {agent.requestsToday} req · {agent.blockedToday} blk
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => openEditModal(agent)}
                        aria-label={`Edit ${agent.name}`}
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
              );
            })}
          </div>
        )
      ) : (
        <div className="card">
          <DataTable
            columns={columns}
            rows={filteredAgents}
            rowKey={(r) => r.id}
            pageSize={8}
            onRowClick={(row) => setSelectedAgent(row)}
            emptyTitle="No agents match your filters"
            emptyDescription="Reset the search bar or register a new AI agent identity."
          />
        </div>
      )}

      {/* Agent Detail Drawer */}
      <SlideDrawer
        open={selectedAgent !== null}
        onClose={() => setSelectedAgent(null)}
        title={selectedAgent ? selectedAgent.name : 'Agent Details'}
        subtitle={selectedAgent ? `${selectedAgent.id} · ${selectedAgent.slug}` : undefined}
        footer={
          selectedAgent && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => openEditModal(selectedAgent)}
              >
                <Edit3 size={14} /> Edit Agent
              </button>
              <button
                type="button"
                className={selectedAgent.status === 'ACTIVE' ? 'btn btn-danger' : 'btn btn-success'}
                onClick={() => setConfirmToggleAgent(selectedAgent)}
              >
                <Power size={14} />
                {selectedAgent.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
              </button>
            </>
          )
        }
      >
        {selectedAgent && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <AgentStatusBadge status={selectedAgent.status} />
              <StatusBadge variant={selectedAgent.identityVerified ? 'success' : 'critical'}>
                {selectedAgent.identityVerified ? 'Identity Verified' : 'Unverified Credential'}
              </StatusBadge>
              <StatusBadge variant="info">Risk: {selectedAgent.riskTier}</StatusBadge>
            </div>

            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              {selectedAgent.purpose}
            </p>

            <div className="kv-grid">
              <div className="kv-item">
                <span className="kv-label">Agent Owner</span>
                <span className="kv-value">{selectedAgent.owner}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Department</span>
                <span className="kv-value">{selectedAgent.department}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Model Runtime</span>
                <span className="kv-value mono">{selectedAgent.model}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">AuthN Method</span>
                <span className="kv-value mono">{selectedAgent.verificationMethod}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Created Timestamp</span>
                <span className="kv-value mono">{formatUtcTimestamp(selectedAgent.createdAt)}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">24h Traffic (Blocked)</span>
                <span className="kv-value mono">
                  {selectedAgent.requestsToday} ({selectedAgent.blockedToday} blocked)
                </span>
              </div>
            </div>

            <div>
              <div className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <KeyRound size={14} /> Cryptographic Identity Fingerprint
              </div>
              <pre className="code-block">{selectedAgent.identityFingerprint}</pre>
            </div>

            <div>
              <div className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <Wrench size={14} /> Assigned Tools &amp; Permission Inspection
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
                <div style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                  {selectedAgent.permissionsSummary}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                  {selectedAgent.assignedTools.map((tool) => (
                    <span key={tool} className="badge badge-cyan">
                      <CheckCircle2 size={11} /> {tool}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </SlideDrawer>

      {/* Register / Edit Agent Modal */}
      {formOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFormOpen(false);
          }}
        >
          <div className="modal-panel" style={{ width: 'min(640px, 100%)' }} role="dialog" aria-modal="true" aria-label={editingAgent ? 'Edit Agent' : 'Register Agent'}>
            <div className="panel-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Bot size={18} style={{ color: 'var(--accent-primary)' }} />
                <div>
                  <h2 style={{ fontSize: '1.06rem', fontWeight: 700 }}>
                    {editingAgent ? `Edit ${editingAgent.name}` : 'Register New AI Agent'}
                  </h2>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    All fields validated with Zod before enrolling in the AgentShield registry.
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div className="panel-body form-grid">
                <div className="form-row-2">
                  <div className="form-field">
                    <label className="form-label" htmlFor="agent-name">Agent Name</label>
                    <input id="agent-name" className="input" {...register('name')} placeholder="e.g. Procurement Auditor" />
                    {errors.name && <span className="form-error">{errors.name.message}</span>}
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="agent-slug">Identity Slug</label>
                    <input id="agent-slug" className="input mono" {...register('slug')} placeholder="e.g. procurement-auditor" />
                    {errors.slug && <span className="form-error">{errors.slug.message}</span>}
                  </div>
                </div>

                <div className="form-row-2">
                  <div className="form-field">
                    <label className="form-label" htmlFor="agent-owner">Agent Owner</label>
                    <input id="agent-owner" className="input" {...register('owner')} placeholder="e.g. Ananya Rao" />
                    {errors.owner && <span className="form-error">{errors.owner.message}</span>}
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="agent-dept">Department</label>
                    <input id="agent-dept" className="input" {...register('department')} placeholder="e.g. Compliance" />
                    {errors.department && <span className="form-error">{errors.department.message}</span>}
                  </div>
                </div>

                <div className="form-row-3">
                  <div className="form-field">
                    <label className="form-label" htmlFor="agent-model">Model</label>
                    <input id="agent-model" className="input mono" {...register('model')} />
                    {errors.model && <span className="form-error">{errors.model.message}</span>}
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="agent-authn">AuthN Method</label>
                    <select id="agent-authn" className="select" style={{ width: '100%' }} {...register('verificationMethod')}>
                      <option value="SPIFFE_X509">SPIFFE X.509</option>
                      <option value="ED25519_KEY">Ed25519 Key</option>
                      <option value="SIGNED_JWT">Signed JWT</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="agent-risk">Risk Tier</label>
                    <select id="agent-risk" className="select" style={{ width: '100%' }} {...register('riskTier')}>
                      <option value="LOW">LOW</option>
                      <option value="MODERATE">MODERATE</option>
                      <option value="HIGH">HIGH</option>
                      <option value="CRITICAL">CRITICAL</option>
                    </select>
                  </div>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="agent-purpose">Operational Purpose</label>
                  <textarea id="agent-purpose" className="textarea" {...register('purpose')} placeholder="Describe intended agent capabilities and boundaries..." />
                  {errors.purpose && <span className="form-error">{errors.purpose.message}</span>}
                </div>

                <div className="form-field">
                  <span className="form-label">Assigned Tools (Least-Privilege Binding)</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {AVAILABLE_TOOLS.map((tool) => {
                      const active = selectedTools.includes(tool);
                      return (
                        <button
                          key={tool}
                          type="button"
                          onClick={() => toggleToolSelection(tool)}
                          className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                          style={{ minHeight: 30, fontSize: '0.74rem' }}
                        >
                          {tool}
                        </button>
                      );
                    })}
                  </div>
                  {errors.assignedTools && <span className="form-error">{errors.assignedTools.message}</span>}
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="agent-perm-summary">Permission Summary</label>
                  <input id="agent-perm-summary" className="input" {...register('permissionsSummary')} placeholder="e.g. Read-only KB search; external writes blocked" />
                  {errors.permissionsSummary && <span className="form-error">{errors.permissionsSummary.message}</span>}
                </div>
              </div>

              <div className="panel-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingAgent ? 'Save Changes' : 'Register Agent'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Activate/Deactivate Confirm */}
      <ConfirmDialog
        open={confirmToggleAgent !== null}
        title={
          confirmToggleAgent?.status === 'ACTIVE'
            ? `Deactivate ${confirmToggleAgent.name}?`
            : `Activate ${confirmToggleAgent?.name}?`
        }
        description={
          confirmToggleAgent?.status === 'ACTIVE'
            ? 'Deactivating this agent immediately suspends simulated gateway authorization for its tool requests.'
            : 'Activating this agent allows its verified identity to be evaluated against active policies.'
        }
        confirmLabel={confirmToggleAgent?.status === 'ACTIVE' ? 'Deactivate Agent' : 'Activate Agent'}
        tone={confirmToggleAgent?.status === 'ACTIVE' ? 'danger' : 'success'}
        onCancel={() => setConfirmToggleAgent(null)}
        onConfirm={() => {
          if (!confirmToggleAgent) return;
          toggleAgentStatus(confirmToggleAgent.id);
          if (selectedAgent?.id === confirmToggleAgent.id) {
            setSelectedAgent((prev) =>
              prev ? { ...prev, status: prev.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' } : null
            );
          }
          pushToast({
            title: 'Agent status updated',
            description: `${confirmToggleAgent.name} is now ${
              confirmToggleAgent.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
            }.`,
            tone: 'info',
          });
          setConfirmToggleAgent(null);
        }}
      />
    </div>
  );
};
