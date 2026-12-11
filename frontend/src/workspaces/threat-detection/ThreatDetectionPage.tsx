import React, { useMemo, useState } from 'react';
import { Search, ShieldAlert } from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import type {
  SeverityLevel,
  ThreatCategory,
  ThreatDetection,
  ThreatTriageStatus,
} from '@/types/domain';
import { formatUtcTimestamp } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import {
  SeverityBadge,
  StatusBadge,
  ThreatStatusBadge,
} from '@/components/badges/StatusBadge';
import { DataTable, type DataColumn } from '@/components/tables/DataTable';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';

const CATEGORIES: { key: ThreatCategory; label: string }[] = [
  { key: 'DIRECT_PROMPT_INJECTION', label: 'Direct Prompt Injection' },
  { key: 'INDIRECT_PROMPT_INJECTION', label: 'Indirect Prompt Injection' },
  { key: 'UNAUTHORIZED_TOOL_INVOCATION', label: 'Unauthorized Tool Invocation' },
  { key: 'SENSITIVE_DATA_EXPOSURE', label: 'Sensitive Information Exposure' },
  { key: 'SUSPICIOUS_EXECUTION_PATTERN', label: 'Suspicious Execution Pattern' },
  { key: 'PRIVILEGE_ESCALATION', label: 'Privilege Escalation Attempt' },
];

export const ThreatDetectionPage: React.FC = () => {
  const { threats, updateThreatStatus } = useAppState();
  const { pushToast } = useToast();

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ThreatCategory>('ALL');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | SeverityLevel>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ThreatTriageStatus>('ALL');
  const [search, setSearch] = useState('');
  const [selectedThreat, setSelectedThreat] = useState<ThreatDetection | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threats.filter((t) => {
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (severityFilter !== 'ALL' && t.severity !== severityFilter) return false;
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.agentName.toLowerCase().includes(q) ||
        t.affectedResource.toLowerCase().includes(q) ||
        t.detectionRule.toLowerCase().includes(q)
      );
    });
  }, [threats, categoryFilter, severityFilter, statusFilter, search]);

  const handleTriage = (threat: ThreatDetection, nextStatus: ThreatTriageStatus) => {
    updateThreatStatus(threat.id, nextStatus);
    setSelectedThreat({ ...threat, status: nextStatus });
    pushToast({
      title: `Threat ${threat.id} marked ${nextStatus}`,
      description: 'Session demonstration triage state updated.',
      tone: nextStatus === 'CONTAINED' ? 'success' : 'info',
    });
  };

  const columns: DataColumn<ThreatDetection>[] = [
    {
      key: 'id',
      header: 'Alert ID',
      render: (row) => (
        <span className="mono" style={{ fontWeight: 600, color: 'var(--accent-primary)' }}>
          {row.id}
        </span>
      ),
    },
    {
      key: 'title',
      header: 'Detection',
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600 }}>{row.title}</div>
          <div className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
            {row.detectionRule}
          </div>
        </div>
      ),
    },
    {
      key: 'agent',
      header: 'Related Agent',
      render: (row) => <span>{row.agentName}</span>,
    },
    {
      key: 'severity',
      header: 'Severity',
      render: (row) => <SeverityBadge severity={row.severity} />,
    },
    {
      key: 'status',
      header: 'Triage Status',
      render: (row) => <ThreatStatusBadge status={row.status} />,
    },
    {
      key: 'source',
      header: 'Origin',
      render: () => <StatusBadge variant="info">DEMO RECORD</StatusBadge>,
    },
    {
      key: 'action',
      header: 'Investigate',
      render: (row) => (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedThreat(row);
          }}
        >
          Inspect
        </button>
      ),
    },
  ];

  return (
    <div>
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Threat Detection Studio</h1>
          <p className="workspace-subtitle">
            Inspect suspicious agent instructions, prompt injection payloads, DLP exposures, and privilege escalation attempts.
          </p>
        </div>
      </div>

      <DemoBanner
        tag="DEMONSTRATION RECORDS"
        message="Records shown here are simulated demonstration threat fixtures. Live detection telemetry will populate once the FastAPI Threat Inspection service is connected."
      />

      {/* Threat Categories Overview */}
      <div className="category-grid">
        {CATEGORIES.map((cat) => {
          const count = threats.filter((t) => t.category === cat.key).length;
          const active = categoryFilter === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              className={`category-card ${active ? 'active' : ''}`}
              onClick={() => setCategoryFilter(active ? 'ALL' : cat.key)}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>{cat.label}</div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  {active ? 'Click to show all categories' : 'Click to filter category'}
                </div>
              </div>
              <span className="badge badge-cyan">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="card">
        <div className="card-header">
          <div className="card-title-wrap">
            <div className="card-title">
              <ShieldAlert size={17} style={{ color: 'var(--status-warning)' }} />
              Threat Detections ({filtered.length})
            </div>
            <div className="card-subtitle">Select any row to open the detailed evidence investigation drawer</div>
          </div>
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
                placeholder="Search threats, agents, affected resources..."
                aria-label="Search threat detections"
              />
            </div>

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
              aria-label="Filter by triage status"
            >
              <option value="ALL">All Triage States</option>
              <option value="OPEN">Open</option>
              <option value="INVESTIGATING">Investigating</option>
              <option value="CONTAINED">Contained</option>
              <option value="DISMISSED">Dismissed</option>
            </select>
          </div>

          <DataTable
            columns={columns}
            rows={filtered}
            rowKey={(r) => r.id}
            pageSize={6}
            onRowClick={(row) => setSelectedThreat(row)}
          />
        </div>
      </div>

      {/* Investigation Drawer */}
      <SlideDrawer
        open={selectedThreat !== null}
        onClose={() => setSelectedThreat(null)}
        title={selectedThreat ? `Threat Investigation · ${selectedThreat.id}` : 'Threat Investigation'}
        subtitle={selectedThreat ? selectedThreat.title : undefined}
        footer={
          selectedThreat && (
            <>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleTriage(selectedThreat, 'INVESTIGATING')}
              >
                Mark Investigating
              </button>
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={() => handleTriage(selectedThreat, 'CONTAINED')}
              >
                Mark Contained
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => handleTriage(selectedThreat, 'DISMISSED')}
              >
                Dismiss
              </button>
            </>
          )
        }
      >
        {selectedThreat && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <SeverityBadge severity={selectedThreat.severity} />
              <ThreatStatusBadge status={selectedThreat.status} />
              <StatusBadge variant="info">SIMULATED DETECTION RECORD</StatusBadge>
            </div>

            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              {selectedThreat.summary}
            </p>

            <div className="kv-grid">
              <div className="kv-item">
                <span className="kv-label">Related Agent</span>
                <span className="kv-value">{selectedThreat.agentName}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Affected Resource</span>
                <span className="kv-value mono">{selectedThreat.affectedResource}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Detection Timestamp</span>
                <span className="kv-value mono">{formatUtcTimestamp(selectedThreat.timestamp)}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Confidence Score</span>
                <span className="kv-value mono">{Math.round(selectedThreat.confidenceScore * 100)}%</span>
              </div>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 6 }}>
                Detection Rule
              </div>
              <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--accent-primary)' }}>
                {selectedThreat.detectionRule}
              </div>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 6 }}>
                Captured Detection Evidence
              </div>
              <pre className="code-block">{selectedThreat.evidencePayload}</pre>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 6 }}>
                Recommended Response
              </div>
              <div
                style={{
                  padding: 12,
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-surface-secondary)',
                  border: '1px solid var(--border-default)',
                  fontSize: '0.85rem',
                }}
              >
                {selectedThreat.recommendedResponse}
              </div>
            </div>
          </div>
        )}
      </SlideDrawer>
    </div>
  );
};
