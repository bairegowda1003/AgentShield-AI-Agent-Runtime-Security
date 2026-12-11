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
  Search,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Terminal,
  Wrench,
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
} from '@/services/mock/demoData';
import type { DecisionType, SecurityEvent, SeverityLevel } from '@/types/domain';
import { formatShortTime, formatUtcTimestamp } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import { MetricCard } from '@/components/cards/MetricCard';
import {
  AgentStatusBadge,
  DecisionBadge,
  SeverityBadge,
  StatusBadge,
  ThreatStatusBadge,
} from '@/components/badges/StatusBadge';
import { DataTable, type DataColumn } from '@/components/tables/DataTable';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import { SecurityTopology } from '@/workspaces/command-center/SecurityTopology';

export const CommandCenterPage: React.FC = () => {
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const {
    lastRefreshedAt,
    isRefreshing,
    refreshDashboard,
    agents,
    policies,
    threats,
    events,
    approvals,
    tamperSimulated,
    prependEvent,
  } = useAppState();

  const [chartWindow, setChartWindow] = useState<'24H' | '7D' | '30D'>('24H');
  const [threatSeverityFilter, setThreatSeverityFilter] = useState<'ALL' | SeverityLevel>('ALL');
  const [feedDecisionFilter, setFeedDecisionFilter] = useState<'ALL' | DecisionType>('ALL');
  const [eventSearch, setEventSearch] = useState('');
  const [eventDecisionFilter, setEventDecisionFilter] = useState<'ALL' | DecisionType>('ALL');
  const [eventSeverityFilter, setEventSeverityFilter] = useState<'ALL' | SeverityLevel>('ALL');
  const [selectedEvent, setSelectedEvent] = useState<SecurityEvent | null>(null);
  const [assessmentRunning, setAssessmentRunning] = useState(false);
  const [assessmentStep, setAssessmentStep] = useState<number | null>(null);

  const metrics = useMemo(() => {
    const registeredAgents = agents.length;
    const activeAgents = agents.filter((a) => a.status === 'ACTIVE').length;
    const verifiedAgents = agents.filter((a) => a.identityVerified).length;
    const toolRequests = agents.reduce((acc, a) => acc + a.requestsToday, 0);
    const blockedActions = agents.reduce((acc, a) => acc + a.blockedToday, 0);
    const activeThreats = threats.filter(
      (t) => t.status === 'OPEN' || t.status === 'INVESTIGATING'
    ).length;
    const pendingApprovals = approvals.filter((a) => a.status === 'PENDING').length;
    const verifiedRatio = registeredAgents ? verifiedAgents / registeredAgents : 1;
    const postureScore = Math.max(
      60,
      Math.round(92 * verifiedRatio - activeThreats * 1.5 - (tamperSimulated ? 18 : 0))
    );

    return {
      registeredAgents,
      activeAgents,
      verifiedAgents,
      toolRequests,
      blockedActions,
      activeThreats,
      pendingApprovals,
      postureScore,
    };
  }, [agents, threats, approvals, tamperSimulated]);

  const activityData =
    chartWindow === '24H'
      ? DEMO_ACTIVITY_24H
      : chartWindow === '7D'
        ? DEMO_ACTIVITY_7D
        : DEMO_ACTIVITY_30D;

  const threatSeverityCounts = useMemo(
    () => ({
      CRITICAL: threats.filter((t) => t.severity === 'CRITICAL').length,
      HIGH: threats.filter((t) => t.severity === 'HIGH').length,
      MEDIUM: threats.filter((t) => t.severity === 'MEDIUM').length,
      LOW: threats.filter((t) => t.severity === 'LOW').length,
    }),
    [threats]
  );

  const filteredThreats = useMemo(() => {
    if (threatSeverityFilter === 'ALL') return threats.slice(0, 5);
    return threats.filter((t) => t.severity === threatSeverityFilter).slice(0, 5);
  }, [threats, threatSeverityFilter]);

  const filteredFeedEvents = useMemo(() => {
    if (feedDecisionFilter === 'ALL') return events.slice(0, 5);
    return events.filter((e) => e.decision === feedDecisionFilter).slice(0, 5);
  }, [events, feedDecisionFilter]);

  const filteredTableEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    return events.filter((e) => {
      if (eventDecisionFilter !== 'ALL' && e.decision !== eventDecisionFilter) return false;
      if (eventSeverityFilter !== 'ALL' && e.severity !== eventSeverityFilter) return false;
      if (!q) return true;
      return (
        e.id.toLowerCase().includes(q) ||
        e.agentName.toLowerCase().includes(q) ||
        e.eventType.toLowerCase().includes(q) ||
        e.tool.toLowerCase().includes(q) ||
        e.resource.toLowerCase().includes(q)
      );
    });
  }, [events, eventSearch, eventDecisionFilter, eventSeverityFilter]);

  const runDemoAssessment = async () => {
    if (assessmentRunning) return;
    setAssessmentRunning(true);
    pushToast({
      title: 'Security Assessment Demo Started',
      description: 'Simulating 9-stage gateway interception and posture verification.',
      tone: 'info',
    });

    for (let i = 0; i < 9; i += 1) {
      setAssessmentStep(i);
      await new Promise((r) => window.setTimeout(r, 220));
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

  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (metrics.postureScore / 100) * circumference;

  const activePoliciesCount = policies.filter((p) => p.enabled).length;

  return (
    <div>
      {/* A. Page Header */}
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Security Command Center</h1>
          <p className="workspace-subtitle">
            Monitor AI agent activity, security decisions and runtime threats from one control plane.
          </p>
          <div className="command-status-strip">
            <span className="status-pill">
              <span
                className="status-dot status-dot-live"
                style={{ backgroundColor: 'var(--status-warning)' }}
              />
              Environment: DEVELOPMENT
            </span>
            <StatusBadge variant="info">DEMO DATA / SIMULATED ENVIRONMENT</StatusBadge>
            <span className="mono" style={{ fontSize: '0.75rem' }}>
              Last updated: {formatShortTime(lastRefreshedAt)}
            </span>
          </div>
        </div>

        <div className="workspace-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              refreshDashboard();
              pushToast({
                title: 'Demo telemetry refreshed',
                description: 'Updated simulated dashboard timestamp.',
                tone: 'info',
              });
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
            {assessmentRunning ? 'Running Demo...' : 'Run Security Assessment'}
          </button>
        </div>
      </div>

      <DemoBanner
        tag="DEMO DATA / SIMULATED ENVIRONMENT"
        message="All metrics, posture statuses, activity charts, threats, and events displayed here are centralized demonstration fixtures. Live enforcement requires future FastAPI + PostgreSQL integration."
      />

      {assessmentRunning && assessmentStep !== null && (
        <div className="assessment-progress" role="status" aria-live="polite">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <strong style={{ fontSize: '0.88rem' }}>
              Simulated Security Assessment (Stage {assessmentStep + 1} of 9)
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

      {/* B. Six KPI Cards */}
      <div className="kpi-6-grid">
        <MetricCard
          label="Registered Agents"
          value={metrics.registeredAgents}
          subtitle="Identities in demo registry"
          trend="demo"
          icon={Bot}
          tone="cyan"
          onClick={() => navigate('/agents')}
        />
        <MetricCard
          label="Active Agents"
          value={metrics.activeAgents}
          subtitle="Operational right now"
          trend={`${metrics.verifiedAgents} verified`}
          trendTone="positive"
          icon={CheckCircle2}
          tone="success"
          onClick={() => navigate('/agents')}
        />
        <MetricCard
          label="Tool Requests"
          value={metrics.toolRequests}
          subtitle="Simulated 24h volume"
          trend="demo 24h"
          icon={Wrench}
          tone="default"
          onClick={() => navigate('/policies')}
        />
        <MetricCard
          label="Blocked Actions"
          value={metrics.blockedActions}
          subtitle="Halted by gateway & policy"
          trend="enforced"
          trendTone="critical"
          icon={ShieldBan}
          tone="critical"
          onClick={() => navigate('/policies')}
        />
        <MetricCard
          label="Active Threats"
          value={metrics.activeThreats}
          subtitle="Open or investigating"
          trend="triaged"
          trendTone="warning"
          icon={ShieldAlert}
          tone="warning"
          onClick={() => navigate('/threats')}
        />
        <MetricCard
          label="Pending Approvals"
          value={metrics.pendingApprovals}
          subtitle="Awaiting human review"
          trend="HITL gate"
          trendTone="warning"
          icon={Clock}
          tone="violet"
          onClick={() => navigate('/governance')}
        />
      </div>

      {/* C. Security Posture Panel + D. Agent Activity Analytics */}
      <div className="posture-analytics-grid">
        <section className="posture-panel-card" aria-label="Security Posture Panel">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <ShieldCheck size={17} style={{ color: 'var(--accent-primary)' }} />
                Security Posture
              </div>
              <div className="card-subtitle">Illustrative demonstration readiness</div>
            </div>
            <StatusBadge variant="neutral">DEMO</StatusBadge>
          </div>

          <div className="card-body">
            <div className="posture-score-header">
              <svg width="70" height="70" viewBox="0 0 70 70" aria-hidden="true" style={{ flexShrink: 0 }}>
                <circle
                  cx="35"
                  cy="35"
                  r={radius}
                  fill="none"
                  stroke="var(--border-default)"
                  strokeWidth="6"
                />
                <circle
                  cx="35"
                  cy="35"
                  r={radius}
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  transform="rotate(-90 35 35)"
                />
                <text
                  x="35"
                  y="39"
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
                <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Overall Demo Score
                </div>
                <div style={{ fontSize: '1.1rem', fontWeight: 700, marginTop: 2 }}>
                  {metrics.postureScore} / 100
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  Illustrative posture across 4 control planes
                </div>
              </div>
            </div>

            <div className="posture-checks-list">
              <div className="posture-check-row">
                <span style={{ color: 'var(--text-secondary)' }}>Agent identity status</span>
                <StatusBadge variant={metrics.verifiedAgents === metrics.registeredAgents ? 'success' : 'warning'}>
                  {metrics.verifiedAgents}/{metrics.registeredAgents} Verified
                </StatusBadge>
              </div>
              <div className="posture-check-row">
                <span style={{ color: 'var(--text-secondary)' }}>Policy enforcement status</span>
                <StatusBadge variant="success">{activePoliciesCount} Active Rules</StatusBadge>
              </div>
              <div className="posture-check-row">
                <span style={{ color: 'var(--text-secondary)' }}>Threat monitoring status</span>
                <StatusBadge variant="info">6 Categories (Sim)</StatusBadge>
              </div>
              <div className="posture-check-row">
                <span style={{ color: 'var(--text-secondary)' }}>Audit integrity status</span>
                <StatusBadge variant={tamperSimulated ? 'critical' : 'success'}>
                  {tamperSimulated ? 'Tamper Detected' : 'SHA-256 Valid'}
                </StatusBadge>
              </div>
            </div>
          </div>
        </section>

        {/* D. Agent Activity Analytics (Recharts) */}
        <section className="card" aria-label="Agent Activity Analytics">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <Activity size={17} style={{ color: 'var(--accent-primary)' }} />
                Agent Activity Analytics
              </div>
              <div className="card-subtitle">
                Allowed, blocked, and approval-required tool requests (simulated data)
              </div>
            </div>
            <div className="tabs-bar" role="group" aria-label="Select analytics time range">
              {([
                { key: '24H', label: '24 Hours' },
                { key: '7D', label: '7 Days' },
                { key: '30D', label: '30 Days' },
              ] as const).map((win) => (
                <button
                  key={win.key}
                  type="button"
                  className={`tab-btn ${chartWindow === win.key ? 'active' : ''}`}
                  onClick={() => setChartWindow(win.key)}
                >
                  {win.label}
                </button>
              ))}
            </div>
          </div>
          <div className="card-body" style={{ height: 290 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activityData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradAllowed" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#34d399" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#34d399" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gradBlocked" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f45d73" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#f45d73" stopOpacity={0.02} />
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
                  name="Allowed Requests"
                  stroke="#34d399"
                  fill="url(#gradAllowed)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="blocked"
                  name="Blocked Requests"
                  stroke="#f45d73"
                  fill="url(#gradBlocked)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="review"
                  name="Approval Required"
                  stroke="#f5b84b"
                  fill="transparent"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Interactive Runtime Security Topology */}
      <div style={{ marginBottom: 16 }}>
        <SecurityTopology activeAssessmentStage={assessmentStep} />
      </div>

      {/* E. Threat Monitoring + F. Runtime Activity Feed */}
      <div className="command-grid-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
        {/* E. Threat Monitoring */}
        <section className="card" aria-label="Threat Monitoring">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <ShieldAlert size={17} style={{ color: 'var(--status-warning)' }} />
                Threat Monitoring
              </div>
              <div className="card-subtitle">Filter simulated threats by severity</div>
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
            <div className="severity-summary-grid">
              {([
                { key: 'CRITICAL', label: 'Critical', color: 'var(--status-critical)' },
                { key: 'HIGH', label: 'High', color: 'var(--status-warning)' },
                { key: 'MEDIUM', label: 'Medium', color: 'var(--status-info)' },
                { key: 'LOW', label: 'Low', color: 'var(--text-secondary)' },
              ] as const).map((sev) => {
                const active = threatSeverityFilter === sev.key;
                return (
                  <button
                    key={sev.key}
                    type="button"
                    className={`severity-chip-btn ${active ? 'active' : ''}`}
                    onClick={() => setThreatSeverityFilter(active ? 'ALL' : sev.key)}
                  >
                    <span style={{ fontSize: '0.72rem', fontWeight: 600, color: sev.color }}>
                      {sev.label}
                    </span>
                    <span className="mono" style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                      {threatSeverityCounts[sev.key]}
                    </span>
                  </button>
                );
              })}
            </div>

            {filteredThreats.length === 0 ? (
              <div style={{ padding: '20px 12px', textAlign: 'center', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                No simulated threats at {threatSeverityFilter} severity.{' '}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setThreatSeverityFilter('ALL')}
                >
                  Reset filter
                </button>
              </div>
            ) : (
              <div className="timeline-list">
                {filteredThreats.map((thr) => (
                  <div
                    key={thr.id}
                    className="timeline-item"
                    style={{
                      flexDirection: 'column',
                      gap: 6,
                      cursor: 'pointer',
                    }}
                    onClick={() => navigate('/threats')}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <SeverityBadge severity={thr.severity} />
                        <ThreatStatusBadge status={thr.status} />
                      </div>
                      <span className="mono" style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                        {formatShortTime(thr.timestamp)}
                      </span>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{thr.title}</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      Agent: <strong>{thr.agentName}</strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* F. Runtime Activity Feed */}
        <section className="card" aria-label="Runtime Activity Feed">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <Terminal size={17} style={{ color: 'var(--accent-primary)' }} />
                Runtime Activity Feed
              </div>
              <div className="card-subtitle">Simulated gateway authorization decisions</div>
            </div>
            <div className="tabs-bar" role="group" aria-label="Filter runtime decisions">
              {(['ALL', 'ALLOW', 'BLOCK', 'REVIEW'] as const).map((dec) => (
                <button
                  key={dec}
                  type="button"
                  className={`tab-btn ${feedDecisionFilter === dec ? 'active' : ''}`}
                  onClick={() => setFeedDecisionFilter(dec)}
                >
                  {dec}
                </button>
              ))}
            </div>
          </div>
          <div className="card-body">
            <div className="timeline-list">
              {filteredFeedEvents.map((evt) => (
                <div
                  key={evt.id}
                  className="timeline-item"
                  style={{ flexDirection: 'column', gap: 6, cursor: 'pointer' }}
                  onClick={() => setSelectedEvent(evt)}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <DecisionBadge decision={evt.decision} />
                      <span style={{ fontWeight: 600, fontSize: '0.84rem' }}>{evt.agentName}</span>
                    </div>
                    <span className="mono" style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                      {formatShortTime(evt.timestamp)}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-primary)' }}>
                    Tool: <code style={{ color: 'var(--accent-secondary)' }}>{evt.tool}</code> ·{' '}
                    <span>{evt.eventType}</span>
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    {evt.summary}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* G. Agent Health */}
      <section className="card" style={{ marginBottom: 16 }} aria-label="Agent Health">
        <div className="card-header">
          <div className="card-title-wrap">
            <div className="card-title">
              <Bot size={17} style={{ color: 'var(--accent-primary)' }} />
              Agent Health &amp; Identity Overview
            </div>
            <div className="card-subtitle">
              Registered demonstration agents, cryptographic verification state, and last seen activity
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => navigate('/agents')}
          >
            View All Agents <ArrowRight size={13} />
          </button>
        </div>
        <div className="card-body">
          <div className="agent-health-grid">
            {agents.map((agent) => (
              <div
                key={agent.id}
                style={{
                  padding: '12px 13px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-surface-secondary)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{agent.name}</div>
                    <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {agent.id} · {agent.model}
                    </div>
                  </div>
                  <AgentStatusBadge status={agent.status} />
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <StatusBadge variant={agent.identityVerified ? 'success' : 'critical'}>
                    {agent.identityVerified ? 'Identity Verified' : 'Unverified'}
                  </StatusBadge>
                  <span className="mono" style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                    Last: {formatShortTime(agent.lastSeenAt)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* H. Recent Security Events Table */}
      <section className="card" aria-label="Recent Security Events">
        <div className="card-header">
          <div className="card-title-wrap">
            <div className="card-title">Recent Security Events</div>
            <div className="card-subtitle">
              Search, filter, and inspect simulated interception events
            </div>
          </div>
          <StatusBadge variant="neutral">Simulated Stream</StatusBadge>
        </div>

        <div className="card-body" style={{ paddingBottom: 0 }}>
          <div className="filter-bar">
            <div className="search-input-wrap">
              <Search size={15} className="search-input-icon" />
              <input
                type="text"
                className="input"
                value={eventSearch}
                onChange={(e) => setEventSearch(e.target.value)}
                placeholder="Search event ID, agent, event type, tool..."
                aria-label="Search recent security events"
              />
            </div>

            <select
              className="select"
              value={eventDecisionFilter}
              onChange={(e) => setEventDecisionFilter(e.target.value as 'ALL' | DecisionType)}
              aria-label="Filter events by decision"
            >
              <option value="ALL">All Decisions</option>
              <option value="ALLOW">ALLOW</option>
              <option value="BLOCK">BLOCK</option>
              <option value="REVIEW">REVIEW</option>
            </select>

            <select
              className="select"
              value={eventSeverityFilter}
              onChange={(e) => setEventSeverityFilter(e.target.value as 'ALL' | SeverityLevel)}
              aria-label="Filter events by severity"
            >
              <option value="ALL">All Severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>
        </div>

        <DataTable
          columns={eventColumns}
          rows={filteredTableEvents}
          rowKey={(r) => r.id}
          pageSize={6}
          loading={isRefreshing}
          onRowClick={(row) => setSelectedEvent(row)}
          emptyTitle="No security events match your filters"
          emptyDescription="Clear the search input or reset decision/severity filters to inspect simulated events."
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
                {row.eventType} · <span className="mono">{row.tool}</span>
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
      </section>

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
