import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  CheckCircle2,
  Eye,
  Flame,
  RefreshCw,
  RotateCcw,
  Search,
  SearchCode,
  ShieldAlert,
} from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import type {
  SeverityLevel,
  ThreatCategory,
  ThreatDetection,
  ThreatTriageStatus,
} from '@/types/domain';
import { formatShortTime } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import { MetricCard } from '@/components/cards/MetricCard';
import {
  SeverityBadge,
  StatusBadge,
  ThreatStatusBadge,
} from '@/components/badges/StatusBadge';
import { DataTable, type DataColumn } from '@/components/tables/DataTable';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import {
  THREAT_CATEGORIES,
  THREAT_CATEGORY_LABELS,
} from './threatConstants';
import { ThreatAnalysisCharts } from './ThreatAnalysisCharts';
import { ThreatInvestigationDrawer } from './ThreatInvestigationDrawer';
import { ThreatDetectionDemoPanel } from './ThreatDetectionDemoPanel';

const SEVERITY_ORDER: Record<SeverityLevel, number> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

export const ThreatDetectionPage: React.FC = () => {
  const {
    dataMode,
    threatSummary,
    threats,
    agents,
    policies,
    auditRecords,
    events,
    isRefreshing,
    refreshDashboard,
    updateThreatStatus,
  } = useAppState();
  const { pushToast } = useToast();

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ThreatCategory>('ALL');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | SeverityLevel>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ThreatTriageStatus>('ALL');
  const [search, setSearch] = useState('');
  const [selectedThreatId, setSelectedThreatId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    threat: ThreatDetection;
    action: 'RESOLVE' | 'REOPEN';
  } | null>(null);

  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const focusId = (location.state as { focusId?: string } | null)?.focusId;
    if (!focusId) return;
    if (threats.some((t) => t.id === focusId)) {
      setSelectedThreatId(focusId);
    }
    void navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, threats, navigate]);

  const selectedThreat = useMemo(
    () => (selectedThreatId ? threats.find((t) => t.id === selectedThreatId) ?? null : null),
    [threats, selectedThreatId]
  );

  const overview = useMemo(() => {
    const total = threats.length;
    const critical = threats.filter((t) => t.severity === 'CRITICAL').length;
    const high = threats.filter((t) => t.severity === 'HIGH').length;
    const investigating = threats.filter((t) => t.status === 'INVESTIGATING').length;
    const resolved = threats.filter(
      (t) => t.status === 'RESOLVED' || t.status === 'CONTAINED'
    ).length;
    return { total, critical, high, investigating, resolved };
  }, [threats]);

  const filteredThreats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threats.filter((t) => {
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (severityFilter !== 'ALL' && t.severity !== severityFilter) return false;
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'RESOLVED') {
          if (t.status !== 'RESOLVED' && t.status !== 'CONTAINED') return false;
        } else if (t.status !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.agentName.toLowerCase().includes(q) ||
        t.requestedTool.toLowerCase().includes(q) ||
        t.detectionSource.toLowerCase().includes(q) ||
        t.detectionRule.toLowerCase().includes(q)
      );
    });
  }, [threats, categoryFilter, severityFilter, statusFilter, search]);

  const hasActiveFilters =
    categoryFilter !== 'ALL' ||
    severityFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    search.trim().length > 0;

  const resetFilters = () => {
    setCategoryFilter('ALL');
    setSeverityFilter('ALL');
    setStatusFilter('ALL');
    setSearch('');
  };

  const handleMarkInvestigating = (threat: ThreatDetection) => {
    updateThreatStatus(threat.id, 'INVESTIGATING', 'Investigation opened in Threat Detection Studio.');
    pushToast({
      title: `Threat ${threat.id} marked Investigating`,
      description: 'Active threat counts remain synchronized across Command Center.',
      tone: 'info',
    });
  };

  const handleConfirmTriage = (note: string) => {
    if (!confirmAction) return;
    const { threat, action } = confirmAction;
    if (action === 'RESOLVE') {
      updateThreatStatus(
        threat.id,
        'RESOLVED',
        note || 'Resolved and verified contained during Threat Detection Studio review.'
      );
      pushToast({
        title: `Threat ${threat.id} resolved`,
        description: 'Status updated to RESOLVED across Threat Studio and Command Center.',
        tone: 'success',
      });
    } else {
      updateThreatStatus(
        threat.id,
        'OPEN',
        note || 'Reopened for follow-up security review.'
      );
      pushToast({
        title: `Threat ${threat.id} reopened`,
        description: 'Status returned to OPEN in session demonstration state.',
        tone: 'warning',
      });
    }
    setConfirmAction(null);
  };

  const columns: DataColumn<ThreatDetection>[] = [
    {
      key: 'id',
      header: 'Threat ID',
      sortable: true,
      sortAccessor: (row) => row.id,
      render: (row) => (
        <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
          {row.id}
        </span>
      ),
    },
    {
      key: 'title',
      header: 'Threat Name',
      sortable: true,
      sortAccessor: (row) => row.title,
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>{row.title}</div>
          <div className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
            tool: {row.requestedTool}
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Threat Category',
      sortable: true,
      sortAccessor: (row) => THREAT_CATEGORY_LABELS[row.category],
      render: (row) => (
        <span style={{ fontSize: '0.81rem', color: 'var(--text-secondary)' }}>
          {THREAT_CATEGORY_LABELS[row.category]}
        </span>
      ),
    },
    {
      key: 'severity',
      header: 'Severity',
      sortable: true,
      sortAccessor: (row) => SEVERITY_ORDER[row.severity],
      render: (row) => <SeverityBadge severity={row.severity} />,
    },
    {
      key: 'agent',
      header: 'Associated Agent',
      sortable: true,
      sortAccessor: (row) => row.agentName,
      render: (row) => (
        <div>
          <div style={{ fontWeight: 500, fontSize: '0.82rem' }}>{row.agentName}</div>
          <div className="mono" style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
            {row.agentId}
          </div>
        </div>
      ),
    },
    {
      key: 'detectionSource',
      header: 'Detection Source',
      sortable: true,
      sortAccessor: (row) => row.detectionSource,
      hideOnMobile: true,
      render: (row) => (
        <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
          {row.detectionSource}
        </span>
      ),
    },
    {
      key: 'timestamp',
      header: 'Detection Time',
      sortable: true,
      sortAccessor: (row) => row.timestamp,
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
          {formatShortTime(row.timestamp)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Investigation Status',
      sortable: true,
      sortAccessor: (row) => row.status,
      render: (row) => <ThreatStatusBadge status={row.status} />,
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
            onClick={() => setSelectedThreatId(row.id)}
          >
            <Eye size={13} /> Investigate
          </button>
          {row.status !== 'RESOLVED' && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setConfirmAction({ threat: row, action: 'RESOLVE' })}
              aria-label={`Resolve ${row.id}`}
              title="Resolve Threat"
            >
              <CheckCircle2 size={14} style={{ color: 'var(--status-success)' }} />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      {/* Page Header */}
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Threat Detection Studio</h1>
          <p className="workspace-subtitle">
            Investigate prompt injections, unauthorized tools, DLP exposures, and malicious arguments across autonomous AI agents.
          </p>
        </div>

        <div className="workspace-actions">
          <StatusBadge variant={dataMode === 'api' ? 'success' : 'warning'}>
            {dataMode === 'api'
              ? `LIVE THREAT TELEMETRY · RULES=${threatSummary?.bySource?.DETERMINISTIC_RULES ?? 0} · LLM=${threatSummary?.bySource?.OLLAMA_CLASSIFIER ?? 0}`
              : 'DEMO DATA / SIMULATED ENVIRONMENT'}
          </StatusBadge>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void refreshDashboard()}
            disabled={isRefreshing}
          >
            <RefreshCw size={15} className={isRefreshing ? 'spin' : undefined} />
            Refresh
          </button>
        </div>
      </div>

      {dataMode === 'demo' && (
        <DemoBanner
          tag="DEMONSTRATION RECORDS"
          message="Detections, confidence scores, and charts below use centralized demonstration fixtures. Live detection streams connect when VITE_DATA_MODE=api."
        />
      )}

      {/* Threat Overview KPI Cards */}
      <div className="kpi-5-grid">
        <MetricCard
          label="Total Detected Threats"
          value={overview.total}
          subtitle="Demo detections across 8 classes"
          icon={ShieldAlert}
          tone="cyan"
          onClick={resetFilters}
        />
        <MetricCard
          label="Critical Threats"
          value={overview.critical}
          subtitle="Highest-priority alerts"
          icon={AlertOctagon}
          tone="critical"
          onClick={() =>
            setSeverityFilter((prev) => (prev === 'CRITICAL' ? 'ALL' : 'CRITICAL'))
          }
        />
        <MetricCard
          label="High-Severity Threats"
          value={overview.high}
          subtitle="Prompt & tool guard escalations"
          icon={Flame}
          tone="warning"
          onClick={() => setSeverityFilter((prev) => (prev === 'HIGH' ? 'ALL' : 'HIGH'))}
        />
        <MetricCard
          label="Investigating"
          value={overview.investigating}
          subtitle="Active analyst triage"
          icon={SearchCode}
          tone="violet"
          onClick={() =>
            setStatusFilter((prev) => (prev === 'INVESTIGATING' ? 'ALL' : 'INVESTIGATING'))
          }
        />
        <MetricCard
          label="Resolved Threats"
          value={overview.resolved}
          subtitle="Contained or mitigated"
          icon={CheckCircle2}
          tone="success"
          onClick={() =>
            setStatusFilter((prev) => (prev === 'RESOLVED' ? 'ALL' : 'RESOLVED'))
          }
        />
      </div>

      {/* 8 Threat Categories Grid */}
      <div className="threat-category-grid" role="group" aria-label="Filter threats by category">
        {THREAT_CATEGORIES.map((cat) => {
          const count = threats.filter((t) => t.category === cat.key).length;
          const active = categoryFilter === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              className={`category-card ${active ? 'active' : ''}`}
              onClick={() => setCategoryFilter(active ? 'ALL' : cat.key)}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.83rem' }}>{cat.label}</div>
                <div
                  style={{
                    fontSize: '0.72rem',
                    color: 'var(--text-secondary)',
                    marginTop: 2,
                    lineHeight: 1.35,
                  }}
                >
                  {cat.description}
                </div>
              </div>
              <span className="badge badge-cyan">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Threat Registry */}
      <section className="card" aria-label="Threat Registry" style={{ marginBottom: 18 }}>
        <div className="card-header">
          <div className="card-title-wrap">
            <div className="card-title">
              <ShieldAlert size={17} style={{ color: 'var(--status-critical)' }} />
              Threat Registry ({filteredThreats.length})
            </div>
            <div className="card-subtitle">
              Select any threat row to open the full Threat Investigation Drawer
            </div>
          </div>
          {hasActiveFilters && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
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
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, threat name, agent, tool, detection source..."
                aria-label="Search threat registry"
              />
            </div>

            <select
              className="select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ThreatCategory)}
              aria-label="Filter by threat category"
            >
              <option value="ALL">All Categories</option>
              {THREAT_CATEGORIES.map((cat) => (
                <option key={cat.key} value={cat.key}>
                  {cat.label}
                </option>
              ))}
            </select>

            <select
              className="select"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as 'ALL' | SeverityLevel)}
              aria-label="Filter by severity"
            >
              <option value="ALL">All Severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>

            <select
              className="select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ThreatTriageStatus)}
              aria-label="Filter by investigation status"
            >
              <option value="ALL">All Statuses</option>
              <option value="OPEN">Open</option>
              <option value="INVESTIGATING">Investigating</option>
              <option value="RESOLVED">Resolved</option>
              <option value="DISMISSED">Dismissed</option>
            </select>
          </div>

          <DataTable
            columns={columns}
            rows={filteredThreats}
            rowKey={(row) => row.id}
            pageSize={6}
            onRowClick={(row) => setSelectedThreatId(row.id)}
            emptyTitle="No matching threats"
            emptyDescription="No demonstration threats match the active search or category filters."
            emptyAction={
              hasActiveFilters ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
                  Reset All Filters
                </button>
              ) : undefined
            }
            renderMobileCard={(row) => (
              <div className="mobile-data-card">
                <div className="mobile-data-card-header">
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
                      {row.id}
                    </span>
                    <SeverityBadge severity={row.severity} />
                    <ThreatStatusBadge status={row.status} />
                  </div>
                  <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                    {formatShortTime(row.timestamp)}
                  </span>
                </div>

                <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{row.title}</div>

                <div className="mobile-data-card-grid">
                  <div>
                    <div className="mobile-data-field-label">Category</div>
                    <div>{THREAT_CATEGORY_LABELS[row.category]}</div>
                  </div>
                  <div>
                    <div className="mobile-data-field-label">Associated Agent</div>
                    <div>{row.agentName}</div>
                  </div>
                  <div>
                    <div className="mobile-data-field-label">Detection Source</div>
                    <div>{row.detectionSource}</div>
                  </div>
                  <div>
                    <div className="mobile-data-field-label">Requested Tool</div>
                    <div className="mono">{row.requestedTool}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setSelectedThreatId(row.id)}
                  >
                    <Eye size={13} /> Investigate
                  </button>
                  {row.status !== 'RESOLVED' && (
                    <button
                      type="button"
                      className="btn btn-success btn-sm"
                      onClick={() => setConfirmAction({ threat: row, action: 'RESOLVE' })}
                    >
                      <CheckCircle2 size={13} /> Resolve
                    </button>
                  )}
                </div>
              </div>
            )}
          />
        </div>
      </section>

      {/* Threat Analysis Visualizations */}
      <ThreatAnalysisCharts threats={threats} />

      {/* Controlled Pattern Detection Demonstration */}
      <ThreatDetectionDemoPanel />

      {/* Threat Investigation Drawer */}
      <ThreatInvestigationDrawer
        threat={selectedThreat}
        agents={agents}
        policies={policies}
        auditRecords={auditRecords}
        events={events}
        onClose={() => setSelectedThreatId(null)}
        onMarkInvestigating={handleMarkInvestigating}
        onRequestResolve={(threat) => setConfirmAction({ threat, action: 'RESOLVE' })}
        onRequestReopen={(threat) => setConfirmAction({ threat, action: 'REOPEN' })}
      />

      {/* Resolve / Reopen Confirmation Dialog */}
      <ConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction?.action === 'RESOLVE'
            ? `Resolve Threat ${confirmAction.threat.id}?`
            : `Reopen Threat ${confirmAction?.threat.id ?? ''}?`
        }
        description={
          confirmAction?.action === 'RESOLVE'
            ? `Confirm that "${confirmAction.threat.title}" has been verified contained or mitigated in this demonstration session.`
            : `Return "${confirmAction?.threat.title ?? ''}" to OPEN status for renewed investigation.`
        }
        confirmLabel={confirmAction?.action === 'RESOLVE' ? 'Confirm Resolve' : 'Confirm Reopen'}
        tone={confirmAction?.action === 'RESOLVE' ? 'success' : 'primary'}
        requireNote
        noteLabel="Triage Note (Recorded in Session)"
        notePlaceholder={
          confirmAction?.action === 'RESOLVE'
            ? 'Summarize containment verification or mitigation applied...'
            : 'Explain why further triage is required...'
        }
        onConfirm={handleConfirmTriage}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};
