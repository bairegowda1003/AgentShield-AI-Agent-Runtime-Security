import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import {
  DEMO_ACTIVITY_24H,
  DEMO_ACTIVITY_30D,
  DEMO_ACTIVITY_7D,
  DEMO_RECOMMENDATIONS,
} from '@/services/mock/demoData';
import type { SecurityEvent, ThreatCategory } from '@/types/domain';
import { formatShortTime, formatUtcTimestamp } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import { MetricCard } from '@/components/cards/MetricCard';
import {
  AgentStatusBadge,
  DecisionBadge,
  SeverityBadge,
  StatusBadge,
} from '@/components/badges/StatusBadge';
import { DataTable, type DataColumn } from '@/components/tables/DataTable';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import { SecurityTopology } from '@/workspaces/command-center/SecurityTopology';

const THREAT_CATEGORY_LABELS: Record<ThreatCategory, string> = {
  DIRECT_PROMPT_INJECTION: 'Prompt Injection',
  INDIRECT_PROMPT_INJECTION: 'Indirect Prompt Injection',
  UNAUTHORIZED_TOOL_INVOCATION: 'Unauthorized Tool Access',
  SENSITIVE_DATA_EXPOSURE: 'Sensitive Data Exposure',
  SUSPICIOUS_EXECUTION_PATTERN: 'Suspicious Agent Activity',
  PRIVILEGE_ESCALATION: 'Privilege Escalation',
};

export const CommandCenterPage: React.FC = () => {
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const {
    environment,
    lastRefreshedAt,
    isRefreshing,
    refreshDashboard,
    agents,
    threats,
    events,
    approvals,
    prependEvent,
  } = useAppState();

  const [chartWindow, setChartWindow] = useState<'24H' | '7D' | '30D'>('24H');
  const [selectedEvent, setSelectedEvent] = useState<SecurityEvent | null>(null);
  const [assessmentRunning, setAssessmentRunning] = useState(false);
  const [assessmentStep, setAssessmentStep] = useState<number | null>(null);

  const metrics = useMemo(() => {
    const activeAgents = agents.filter((a) => a.status === 'ACTIVE').length;
    const blockedRequests = agents.reduce((acc, a) => acc + a.blockedToday, 0);
    const activeThreats = threats.filter(
      (t) => t.status === 'OPEN' || t.status === 'INVESTIGATING'
    ).length;
    const pendingApprovals = approvals.filter((a) => a.status === 'PENDING').length;
    const verifiedRatio = agents.length
      ? agents.filter((a) => a.identityVerified).length / agents.length
      : 1;
    const postureScore = Math.max(60, Math.round(92 * verifiedRatio - activeThreats * 1.5));

    return {
      totalAgents: agents.length,
      activeAgents,
      blockedRequests,
      activeThreats,
      pendingApprovals,
      postureScore,
    };
  }, [agents, threats, approvals]);

  const activityData =
    chartWindow === '24H'
      ? DEMO_ACTIVITY_24H
      : chartWindow === '7D'
        ? DEMO_ACTIVITY_7D
        : DEMO_ACTIVITY_30D;

  const runDemoAssessment = async () => {
    if (assessmentRunning) return;
    setAssessmentRunning(true);
    pushToast({
      title: 'Security Assessment Demo Started',
      description: 'Simulating 9-stage gateway interception and posture check.',
      tone: 'info',
    });

    for (let i = 0; i < 9; i += 1) {
      setAssessmentStep(i);
      await new Promise((r) => window.setTimeout(r, 240));
    }

    const simulatedEvent: SecurityEvent = {
      id: `evt-${Math.floor(9100 + Math.random() * 800)}`,
      timestamp: new Date().toISOString(),
      agentId: 'agt-01',
      agentName: 'FinOps Research Agent',
      eventType: 'Simulated Assessment Check',
      resource: 'prod_finance_ledger (probe)',
      tool: 'raw_sql_dump',
      decision: 'BLOCK',
      severity: 'HIGH',
      summary:
        'Frontend demonstration assessment verified unauthorized SQL probe is intercepted and blocked at Policy Engine.',
      payloadExcerpt: '{ "mode": "frontend_assessment_demo", "tool": "raw_sql_dump", "blocked": true }',
      latencyMs: 13,
      policyMatched: 'pol-002',
      isDemo: true,
    };

    prependEvent(simulatedEvent);
    setAssessmentStep(null);
    setAssessmentRunning(false);
    pushToast({
      title: 'Security Assessment Demo Complete',
      description: `Added simulated interception event ${simulatedEvent.id} to Recent Events.`,
      tone: 'success',
    });
  };

  const eventColumns: DataColumn<SecurityEvent>[] = [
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
        <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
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
      key: 'eventType',
      header: 'Event Type',
      render: (row) => <span>{row.eventType}</span>,
    },
    {
      key: 'resource',
      header: 'Resource',
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.77rem' }}>
          {row.resource}
        </span>
      ),
    },
    {
      key: 'decision',
      header: 'Decision',
      render: (row) => <DecisionBadge decision={row.decision} />,
    },
    {
      key: 'severity',
      header: 'Severity',
      render: (row) => <SeverityBadge severity={row.severity} />,
    },
    {
      key: 'details',
      header: 'Details',
      render: (row) => (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedEvent(row);
          }}
        >
          Inspect
        </button>
      ),
    },
  ];

  // Radial gauge circumference calculations
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (metrics.postureScore / 100) * circumference;

  return (
    <div>
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">AI Agent Security Command Center</h1>
          <div className="command-status-strip">
            <span className="status-pill">
              <span
                className="status-dot status-dot-live"
                style={{ backgroundColor: 'var(--status-warning)' }}
              />
              {environment}
            </span>
            <span className="status-pill">
              <ShieldCheck size={13} style={{ color: 'var(--accent-primary)' }} />
              Frontend UI Foundation
            </span>
            <span className="mono" style={{ fontSize: '0.76rem' }}>
              Updated {formatShortTime(lastRefreshedAt)}
            </span>
          </div>
        </div>

        <div className="workspace-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              refreshDashboard();
              pushToast({ title: 'Dashboard refreshed', description: 'Updated demonstration timestamp.', tone: 'info' });
            }}
            disabled={isRefreshing}
          >
            <RefreshCw size={15} className={isRefreshing ? 'status-dot-live' : undefined} />
            Refresh
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void runDemoAssessment()}
            disabled={assessmentRunning}
          >
            <Play size={15} />
            {assessmentRunning ? 'Running Assessment...' : 'Run Security Assessment'}
          </button>
        </div>
      </div>

      <DemoBanner message="Telemetry, posture metrics, and threat timelines below are simulated demonstration fixtures prepared for future FastAPI + PostgreSQL integration." />

      {assessmentRunning && assessmentStep !== null && (
        <div className="assessment-progress" role="status" aria-live="polite">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <strong style={{ fontSize: '0.88rem' }}>
              Controlled Frontend Security Assessment (Stage {assessmentStep + 1} of 9)
            </strong>
            <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--accent-primary)' }}>
              {Math.round(((assessmentStep + 1) / 9) * 100)}%
            </span>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${Math.round(((assessmentStep + 1) / 9) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Hero Visual Feature: Runtime Security Topology */}
      <div style={{ marginBottom: 16 }}>
        <SecurityTopology activeAssessmentStage={assessmentStep} />
      </div>

      {/* Distinctive Posture Gauge + 5-Metric Telemetry Ribbon */}
      <div className="command-hero-strip">
        <div
          className="posture-gauge-card"
          role="button"
          tabIndex={0}
          onClick={() => navigate('/verification')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              navigate('/verification');
            }
          }}
          style={{ cursor: 'pointer' }}
        >
          <svg width="68" height="68" viewBox="0 0 68 68" aria-hidden="true" style={{ flexShrink: 0 }}>
            <circle
              cx="34"
              cy="34"
              r={radius}
              fill="none"
              stroke="var(--border-default)"
              strokeWidth="6"
            />
            <circle
              cx="34"
              cy="34"
              r={radius}
              fill="none"
              stroke="var(--accent-primary)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              transform="rotate(-90 34 34)"
            />
            <text
              x="34"
              y="38"
              textAnchor="middle"
              fill="var(--text-primary)"
              fontSize="15"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              {metrics.postureScore}
            </text>
          </svg>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--accent-primary)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Security Posture
            </div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, marginTop: 2 }}>
              {metrics.postureScore} / 100 Index
            </div>
            <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)', marginTop: 2 }}>
              Demonstration score across identity &amp; policy controls
            </div>
          </div>
        </div>

        <div className="telemetry-ribbon-grid">
          <MetricCard
            label="Registered Agents"
            value={metrics.totalAgents}
            subtitle="Total identities"
            icon={Bot}
            tone="cyan"
            onClick={() => navigate('/agents')}
          />
          <MetricCard
            label="Active Agents"
            value={metrics.activeAgents}
            subtitle="Verified & ready"
            icon={CheckCircle2}
            tone="success"
            onClick={() => navigate('/agents')}
          />
          <MetricCard
            label="Blocked Requests"
            value={metrics.blockedRequests}
            subtitle="Policy blocks (24h)"
            icon={ShieldBan}
            tone="critical"
            onClick={() => navigate('/policies')}
          />
          <MetricCard
            label="Active Threats"
            value={metrics.activeThreats}
            subtitle="Open / investigating"
            icon={ShieldAlert}
            tone="warning"
            onClick={() => navigate('/threats')}
          />
          <MetricCard
            label="Pending Approvals"
            value={metrics.pendingApprovals}
            subtitle="Human review queue"
            icon={Clock}
            tone="warning"
            onClick={() => navigate('/governance')}
          />
        </div>
      </div>

      {/* Security Activity Chart + Threat Activity Timeline */}
      <div className="command-grid-2">
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <Activity size={17} style={{ color: 'var(--accent-primary)' }} />
                Security Activity Overview
              </div>
              <div className="card-subtitle">
                Allowed, blocked, review-gated calls, and incidents (demo data)
              </div>
            </div>
            <div className="tabs-bar" role="group" aria-label="Chart timeframe">
              {(['24H', '7D', '30D'] as const).map((win) => (
                <button
                  key={win}
                  type="button"
                  className={`tab-btn ${chartWindow === win ? 'active' : ''}`}
                  onClick={() => setChartWindow(win)}
                >
                  {win}
                </button>
              ))}
            </div>
          </div>
          <div className="card-body" style={{ height: 285 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activityData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradAllowed" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22c55e" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#22c55e" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gradBlocked" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={12} />
                <YAxis stroke="var(--text-muted)" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area
                  type="monotone"
                  dataKey="allowed"
                  name="Allowed"
                  stroke="#22c55e"
                  fill="url(#gradAllowed)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="blocked"
                  name="Blocked"
                  stroke="#ef4444"
                  fill="url(#gradBlocked)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="review"
                  name="Review Required"
                  stroke="#f59e0b"
                  fill="transparent"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="incidents"
                  name="Incidents"
                  stroke="#75a9ff"
                  fill="transparent"
                  strokeWidth={1.8}
                  strokeDasharray="4 3"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <ShieldAlert size={17} style={{ color: 'var(--status-warning)' }} />
                Threat Activity Timeline
              </div>
              <div className="card-subtitle">Recent suspicious instructions &amp; policy triggers</div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => navigate('/threats')}
            >
              View All <ArrowRight size={13} />
            </button>
          </div>
          <div className="card-body">
            <div className="timeline-list">
              {threats.slice(0, 5).map((thr) => {
                const dotColor =
                  thr.severity === 'CRITICAL'
                    ? 'var(--status-critical)'
                    : thr.severity === 'HIGH'
                      ? 'var(--status-warning)'
                      : 'var(--accent-secondary)';
                return (
                  <div key={thr.id} className="timeline-item">
                    <span
                      className="timeline-marker"
                      style={{ backgroundColor: dotColor }}
                      aria-hidden="true"
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <span style={{ fontSize: '0.74rem', fontWeight: 600, color: dotColor }}>
                          {THREAT_CATEGORY_LABELS[thr.category]}
                        </span>
                        <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          {formatShortTime(thr.timestamp)}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 600, marginTop: 2 }}>
                        {thr.title}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                        {thr.agentName} · <span className="mono">{thr.affectedResource}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Security Events (Desktop Table + Mobile Cards) */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-header">
          <div className="card-title-wrap">
            <div className="card-title">Recent Security Events</div>
            <div className="card-subtitle">
              Intercepted tool calls evaluated by Gateway, Policy Engine, and Threat Inspection
            </div>
          </div>
          <StatusBadge variant="neutral">Simulated Stream</StatusBadge>
        </div>
        <DataTable
          columns={eventColumns}
          rows={events}
          rowKey={(r) => r.id}
          pageSize={6}
          loading={isRefreshing}
          onRowClick={(row) => setSelectedEvent(row)}
          renderMobileCard={(row) => (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
                  {row.id}
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <DecisionBadge decision={row.decision} />
                  <SeverityBadge severity={row.severity} />
                </div>
              </div>
              <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>{row.agentName}</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {row.eventType} · <span className="mono">{row.resource}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}>
                <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  {formatShortTime(row.timestamp)}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedEvent(row);
                  }}
                >
                  Inspect
                </button>
              </div>
            </div>
          )}
        />
      </div>

      {/* Agent Health & Security Recommendations */}
      <div className="command-grid-2" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 0 }}>
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <Bot size={17} style={{ color: 'var(--accent-primary)' }} />
                Agent Health &amp; Identity Panel
              </div>
              <div className="card-subtitle">Verification status and daily enforcement load</div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => navigate('/agents')}
            >
              Manage <ArrowRight size={13} />
            </button>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {agents.slice(0, 5).map((agent) => (
              <div
                key={agent.id}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '9px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-surface-secondary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>{agent.name}</div>
                  <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                    {agent.model} · {agent.requestsToday} req / {agent.blockedToday} blocked
                  </div>
                </div>
                <AgentStatusBadge status={agent.status} />
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <Sparkles size={17} style={{ color: 'var(--accent-secondary)' }} />
                Security Recommendations
              </div>
              <div className="card-subtitle">Suggested governance actions from demonstration state</div>
            </div>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {DEMO_RECOMMENDATIONS.map((rec) => (
              <div
                key={rec.id}
                style={{
                  padding: '11px 13px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-surface-secondary)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontWeight: 600, fontSize: '0.86rem' }}>{rec.title}</span>
                  <SeverityBadge severity={rec.severity} />
                </div>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{rec.description}</p>
                <div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => navigate(rec.targetWorkspace)}
                  >
                    {rec.actionLabel} <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Event Details Drawer */}
      <SlideDrawer
        open={selectedEvent !== null}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent ? `Event ${selectedEvent.id}` : 'Event Details'}
        subtitle={selectedEvent ? `${selectedEvent.eventType} · Demonstration Record` : undefined}
      >
        {selectedEvent && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <DecisionBadge decision={selectedEvent.decision} />
              <SeverityBadge severity={selectedEvent.severity} />
              <StatusBadge variant="neutral">DEMO FIXTURE</StatusBadge>
            </div>

            <div className="kv-grid">
              <div className="kv-item">
                <span className="kv-label">Agent</span>
                <span className="kv-value">{selectedEvent.agentName}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Tool</span>
                <span className="kv-value mono">{selectedEvent.tool}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Resource</span>
                <span className="kv-value mono">{selectedEvent.resource}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Policy Matched</span>
                <span className="kv-value mono">{selectedEvent.policyMatched}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Timestamp</span>
                <span className="kv-value mono">{formatUtcTimestamp(selectedEvent.timestamp)}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Gateway Latency</span>
                <span className="kv-value mono">{selectedEvent.latencyMs} ms</span>
              </div>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 6 }}>
                Interception Summary
              </div>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                {selectedEvent.summary}
              </p>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 6 }}>
                Captured Payload Excerpt
              </div>
              <pre className="code-block">{selectedEvent.payloadExcerpt}</pre>
            </div>
          </div>
        )}
      </SlideDrawer>
    </div>
  );
};
