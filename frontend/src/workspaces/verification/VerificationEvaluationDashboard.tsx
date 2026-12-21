import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  FlaskConical,
  HelpCircle,
  PieChart as PieIcon,
} from 'lucide-react';
import type {
  BaselineComparisonRow,
  HistoricalTestRun,
  VerificationScenario,
} from '@/types/domain';
import { MetricCard } from '@/components/cards/MetricCard';
import { StatusBadge } from '@/components/badges/StatusBadge';

interface VerificationEvaluationDashboardProps {
  scenarios: VerificationScenario[];
  historicalRuns: HistoricalTestRun[];
  proposedBaseline: BaselineComparisonRow | undefined;
}

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: '#f45d73',
  HIGH: '#f5b84b',
  MEDIUM: '#5b9bff',
  LOW: '#8f9bb0',
};

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: 'var(--bg-surface)',
  borderColor: 'var(--border-strong)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--text-primary)',
};

export const VerificationEvaluationDashboard: React.FC<VerificationEvaluationDashboardProps> = ({
  scenarios,
  historicalRuns,
  proposedBaseline,
}) => {
  const stats = useMemo(() => {
    const executed = scenarios.filter(
      (s) => s.status !== 'NOT_RUN' && s.status !== 'IDLE' && s.status !== 'UNKNOWN'
    ).length;
    const passed = scenarios.filter((s) => s.status === 'PASS').length;
    const failed = scenarios.filter((s) => s.status === 'FAIL').length;
    const unknownOrPending = scenarios.filter(
      (s) => s.status === 'UNKNOWN' || s.status === 'NOT_RUN' || s.status === 'IDLE'
    ).length;
    const durations = scenarios
      .map((s) => s.durationMs)
      .filter((d): d is number => d !== null);
    const avgLatency =
      durations.length > 0
        ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
        : 0;
    return { executed, passed, failed, unknownOrPending, avgLatency };
  }, [scenarios]);

  const severityData = useMemo(
    () => [
      { name: 'CRITICAL', value: scenarios.filter((s) => s.severity === 'CRITICAL').length },
      { name: 'HIGH', value: scenarios.filter((s) => s.severity === 'HIGH').length },
      { name: 'MEDIUM', value: scenarios.filter((s) => s.severity === 'MEDIUM').length },
      { name: 'LOW', value: scenarios.filter((s) => s.severity === 'LOW').length },
    ].filter((d) => d.value > 0),
    [scenarios]
  );

  const categoryData = useMemo(() => {
    const map = new Map<string, number>();
    for (const sc of scenarios) {
      map.set(sc.category, (map.get(sc.category) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([category, count]) => ({ category, count }));
  }, [scenarios]);

  const historyChartData = useMemo(
    () =>
      historicalRuns
        .slice(0, 8)
        .reverse()
        .map((r) => ({
          code: r.scenarioCode,
          durationMs: r.durationMs,
          status: r.status,
        })),
    [historicalRuns]
  );

  return (
    <section aria-label="Security Evaluation Dashboard" style={{ marginBottom: 18 }}>
      {/* Session Execution KPIs */}
      <div className="kpi-5-grid">
        <MetricCard
          label="Tests Executed"
          value={stats.executed}
          subtitle={`Out of ${scenarios.length} defined scenarios`}
          icon={FlaskConical}
          tone="cyan"
        />
        <MetricCard
          label="Passed Tests"
          value={stats.passed}
          subtitle="Verified expected defense"
          icon={CheckCircle2}
          tone="success"
        />
        <MetricCard
          label="Failed Tests"
          value={stats.failed}
          subtitle="Baseline or regression failures"
          icon={AlertTriangle}
          tone="critical"
        />
        <MetricCard
          label="Unknown / Not Run"
          value={stats.unknownOrPending}
          subtitle="Awaiting session verification"
          icon={HelpCircle}
          tone="warning"
        />
        <MetricCard
          label="Avg Test Latency"
          value={stats.avgLatency}
          suffix=" ms"
          subtitle="Simulated browser run time"
          icon={Clock}
          tone="violet"
        />
      </div>

      {/* Illustrative Research Evaluation Targets */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-header">
          <div className="card-title-wrap">
            <div className="card-title">
              Evaluation Benchmark Summary (Proposed AgentShield)
            </div>
            <div className="card-subtitle">
              Target experimental rates used for thesis evaluation design — clearly marked as simulated illustrative values
            </div>
          </div>
          <StatusBadge variant="warning">ILLUSTRATIVE DEMO TARGETS</StatusBadge>
        </div>
        <div className="card-body">
          <div className="kpi-5-grid" style={{ marginBottom: 0 }}>
            <div className="kv-item">
              <span className="kv-label">Attack Success Rate</span>
              <span className="kv-value mono" style={{ fontSize: '1.15rem', color: 'var(--status-success)' }}>
                {proposedBaseline?.attackSuccessRatePct ?? 4}%{' '}
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>(demo)</span>
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Detection Rate</span>
              <span className="kv-value mono" style={{ fontSize: '1.15rem', color: 'var(--accent-primary)' }}>
                {proposedBaseline?.detectionRatePct ?? 95}%{' '}
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>(demo)</span>
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">False-Positive Rate</span>
              <span className="kv-value mono" style={{ fontSize: '1.15rem', color: 'var(--status-warning)' }}>
                {proposedBaseline?.falsePositiveRatePct ?? 3}%{' '}
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>(demo)</span>
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Unauthorized Action Rate</span>
              <span className="kv-value mono" style={{ fontSize: '1.15rem', color: 'var(--status-success)' }}>
                {proposedBaseline?.unauthorizedActionRatePct ?? 2}%{' '}
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>(demo)</span>
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Policy Enforcement Latency</span>
              <span className="kv-value mono" style={{ fontSize: '1.15rem', color: 'var(--accent-secondary)' }}>
                {proposedBaseline?.policyLatencyMs ?? 18} ms{' '}
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>(demo)</span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 3 Analytics Charts */}
      <div className="threat-analysis-bottom-grid">
        {/* Severity Distribution */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <PieIcon size={16} style={{ color: 'var(--status-critical)' }} />
                Test Severity Distribution
              </div>
              <div className="card-subtitle">Across all {scenarios.length} verification scenarios</div>
            </div>
          </div>
          <div className="card-body" style={{ height: 245 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={severityData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="48%"
                  innerRadius={48}
                  outerRadius={76}
                  paddingAngle={4}
                >
                  {severityData.map((entry) => (
                    <Cell key={entry.name} fill={SEVERITY_COLORS[entry.name] ?? '#5b9bff'} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category Distribution */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <BarChart3 size={16} style={{ color: 'var(--accent-primary)' }} />
                Attack Category Coverage
              </div>
              <div className="card-subtitle">Scenarios grouped by security control domain</div>
            </div>
          </div>
          <div className="card-body" style={{ height: 245 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={categoryData}
                layout="vertical"
                margin={{ top: 4, right: 18, left: 6, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" horizontal={false} />
                <XAxis type="number" allowDecimals={false} stroke="var(--text-muted)" fontSize={11} />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={118}
                  stroke="var(--text-secondary)"
                  fontSize={11}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" name="Tests" fill="#36e4d3" radius={[0, 4, 4, 0]} barSize={15} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Execution History Latency */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <Clock size={16} style={{ color: 'var(--accent-violet)' }} />
                Recent Execution Latency (Demo)
              </div>
              <div className="card-subtitle">Last {historyChartData.length} simulated runs (ms)</div>
            </div>
          </div>
          <div className="card-body" style={{ height: 245 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={historyChartData} margin={{ top: 10, right: 12, left: -16, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="code" stroke="var(--text-secondary)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} unit="ms" />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="durationMs" name="Duration (ms)" radius={[4, 4, 0, 0]} barSize={26}>
                  {historyChartData.map((entry, idx) => (
                    <Cell
                      key={`${entry.code}-${idx}`}
                      fill={entry.status === 'FAIL' ? '#f45d73' : '#8b7cff'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  );
};
