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
import { formatShortTime, formatUtcTimestamp } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import {
  SeverityBadge,
  StatusBadge,
  ThreatStatusBadge,
} from '@/components/badges/StatusBadge';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import { EmptyState } from '@/components/feedback/StateViews';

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
  const [activeId, setActiveId] = useState<string>(threats[0]?.id ?? '');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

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

  const activeThreat =
    filtered.find((t) => t.id === activeId) ?? filtered[0] ?? null;

  const handleTriage = (threat: ThreatDetection, nextStatus: ThreatTriageStatus) => {
    updateThreatStatus(threat.id, nextStatus);
    pushToast({
      title: `Threat ${threat.id} marked ${nextStatus}`,
      description: 'Session demonstration triage state updated.',
      tone: nextStatus === 'CONTAINED' ? 'success' : 'info',
    });
  };

  const renderInvestigationBody = (threat: ThreatDetection) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <SeverityBadge severity={threat.severity} />
        <ThreatStatusBadge status={threat.status} />
        <StatusBadge variant="info">DEMO RECORD</StatusBadge>
      </div>

      <div>
        <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>{threat.title}</h3>
        <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: 4 }}>
          {threat.summary}
        </p>
      </div>

      <div className="kv-grid">
        <div className="kv-item">
          <span className="kv-label">Related Agent</span>
          <span className="kv-value">{threat.agentName}</span>
        </div>
        <div className="kv-item">
          <span className="kv-label">Affected Resource</span>
          <span className="kv-value mono">{threat.affectedResource}</span>
        </div>
        <div className="kv-item">
          <span className="kv-label">Detection Timestamp</span>
          <span className="kv-value mono">{formatUtcTimestamp(threat.timestamp)}</span>
        </div>
        <div className="kv-item">
          <span className="kv-label">Confidence Score</span>
          <span className="kv-value mono">{Math.round(threat.confidenceScore * 100)}%</span>
        </div>
      </div>

      <div>
        <div className="form-label" style={{ marginBottom: 4 }}>Detection Rule</div>
        <div className="mono" style={{ fontSize: '0.79rem', color: 'var(--accent-primary)' }}>
          {threat.detectionRule}
        </div>
      </div>

      <div>
        <div className="form-label" style={{ marginBottom: 5 }}>Captured Detection Evidence</div>
        <pre className="code-block">{threat.evidencePayload}</pre>
      </div>

      <div>
        <div className="form-label" style={{ marginBottom: 5 }}>Recommended Response</div>
        <div
          style={{
            padding: 12,
            borderRadius: 'var(--radius-sm)',
            background: 'var(--bg-surface-secondary)',
            border: '1px solid var(--border-default)',
            fontSize: '0.84rem',
          }}
        >
          {threat.recommendedResponse}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => handleTriage(threat, 'INVESTIGATING')}
        >
          Mark Investigating
        </button>
        <button
          type="button"
          className="btn btn-success btn-sm"
          onClick={() => handleTriage(threat, 'CONTAINED')}
        >
          Mark Contained
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => handleTriage(threat, 'DISMISSED')}
        >
          Dismiss
        </button>
      </div>
    </div>
  );

  return (
    <div>
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Threat Detection Studio</h1>
          <p className="workspace-subtitle">
            Investigate suspicious agent instructions, prompt injection payloads, DLP exposures, and privilege escalation attempts.
          </p>
        </div>
      </div>

      <DemoBanner
        tag="DEMONSTRATION RECORDS"
        message="Records shown here are simulated demonstration threat fixtures. Live detection telemetry will populate once the FastAPI Threat Inspection service is connected."
      />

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
                <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{cat.label}</div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  {active ? 'Showing category (click to reset)' : 'Filter by category'}
                </div>
              </div>
              <span className="badge badge-cyan">{count}</span>
            </button>
          );
        })}
      </div>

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

      <div className="threat-split-layout">
        {/* Left: Threat Feed */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <ShieldAlert size={17} style={{ color: 'var(--status-warning)' }} />
                Detection Queue ({filtered.length})
              </div>
              <div className="card-subtitle">Select an alert to inspect evidence and triage</div>
            </div>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filtered.length === 0 ? (
              <EmptyState
                title="No matching threats"
                description="Reset your severity, category, or search filters."
              />
            ) : (
              filtered.map((thr) => {
                const selected = activeThreat?.id === thr.id;
                return (
                  <button
                    key={thr.id}
                    type="button"
                    onClick={() => {
                      setActiveId(thr.id);
                      if (window.matchMedia('(max-width: 1080px)').matches) {
                        setMobileDrawerOpen(true);
                      }
                    }}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: 'var(--radius-md)',
                      background: selected ? 'var(--accent-primary-dim)' : 'var(--bg-surface-secondary)',
                      border: `1px solid ${selected ? 'var(--accent-primary-border)' : 'var(--border-default)'}`,
                      textAlign: 'left',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, width: '100%' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)', fontSize: '0.78rem' }}>
                          {thr.id}
                        </span>
                        <SeverityBadge severity={thr.severity} />
                        <ThreatStatusBadge status={thr.status} />
                      </div>
                      <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {formatShortTime(thr.timestamp)}
                      </span>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                      {thr.title}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      {thr.agentName} · <span className="mono">{thr.affectedResource}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Desktop Live Evidence Inspector */}
        <div className="card threat-desktop-inspector">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                Investigation Workbench {activeThreat ? `· ${activeThreat.id}` : ''}
              </div>
              <div className="card-subtitle">Captured payload evidence and response guidance</div>
            </div>
          </div>
          <div className="card-body">
            {activeThreat ? (
              renderInvestigationBody(activeThreat)
            ) : (
              <EmptyState
                title="Select a threat alert"
                description="Choose an item from the detection queue to inspect evidence."
              />
            )}
          </div>
        </div>
      </div>

      {/* Tablet/Mobile Investigation Drawer */}
      <SlideDrawer
        open={mobileDrawerOpen && activeThreat !== null}
        onClose={() => setMobileDrawerOpen(false)}
        title={activeThreat ? `Threat Investigation · ${activeThreat.id}` : 'Threat Investigation'}
        subtitle={activeThreat?.detectionRule}
      >
        {activeThreat && renderInvestigationBody(activeThreat)}
      </SlideDrawer>
    </div>
  );
};
