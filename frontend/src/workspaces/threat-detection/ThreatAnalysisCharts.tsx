import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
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
import { Activity, BarChart3, PieChart as PieIcon } from 'lucide-react';
import type { ThreatDetection } from '@/types/domain';
import { useAuth } from '@/contexts/AuthContext';
import { StatusBadge } from '@/components/badges/StatusBadge';
import {
  DEMO_THREAT_ACTIVITY_SERIES,
  THREAT_CATEGORIES,
} from './threatConstants';

interface ThreatAnalysisChartsProps {
  threats: ThreatDetection[];
}

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: '#f45d73',
  HIGH: '#f5b84b',
  MEDIUM: '#5b9bff',
  LOW: '#8f9bb0',
};

const STATUS_COLORS: Record<string, string> = {
  Open: '#f45d73',
  Investigating: '#f5b84b',
  Resolved: '#34d399',
  Dismissed: '#8f9bb0',
};

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: 'var(--bg-surface)',
  borderColor: 'var(--border-strong)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--text-primary)',
};

export const ThreatAnalysisCharts: React.FC<ThreatAnalysisChartsProps> = ({ threats }) => {
  const { dataMode } = useAuth();

  const activitySeries = useMemo(() => {
    if (dataMode === 'demo') return DEMO_THREAT_ACTIVITY_SERIES;
    const buckets = new Map<string, { window: string; critical: number; high: number; mediumLow: number }>();
    for (const t of [...threats].reverse()) {
      const dt = new Date(t.timestamp);
      const win = `${String(dt.getHours()).padStart(2, '0')}:00`;
      const row = buckets.get(win) ?? { window: win, critical: 0, high: 0, mediumLow: 0 };
      if (t.severity === 'CRITICAL') row.critical += 1;
      else if (t.severity === 'HIGH') row.high += 1;
      else row.mediumLow += 1;
      buckets.set(win, row);
    }
    return Array.from(buckets.values());
  }, [dataMode, threats]);

  const categoryData = useMemo(
    () =>
      THREAT_CATEGORIES.map((cat) => ({
        name: cat.shortLabel,
        count: threats.filter((t) => t.category === cat.key).length,
      })),
    [threats]
  );

  const severityData = useMemo(
    () => [
      { name: 'CRITICAL', value: threats.filter((t) => t.severity === 'CRITICAL').length },
      { name: 'HIGH', value: threats.filter((t) => t.severity === 'HIGH').length },
      { name: 'MEDIUM', value: threats.filter((t) => t.severity === 'MEDIUM').length },
      { name: 'LOW', value: threats.filter((t) => t.severity === 'LOW').length },
    ],
    [threats]
  );

  const statusData = useMemo(
    () => [
      { name: 'Open', count: threats.filter((t) => t.status === 'OPEN').length },
      { name: 'Investigating', count: threats.filter((t) => t.status === 'INVESTIGATING').length },
      {
        name: 'Resolved',
        count: threats.filter((t) => t.status === 'RESOLVED' || t.status === 'CONTAINED').length,
      },
      { name: 'Dismissed', count: threats.filter((t) => t.status === 'DISMISSED').length },
    ],
    [threats]
  );

  const agentData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const threat of threats) {
      counts.set(threat.agentName, (counts.get(threat.agentName) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([agent, count]) => ({
        agent: agent.replace(' Agent', '').replace(' Assistant', ''),
        fullAgent: agent,
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [threats]);

  return (
    <section aria-label="Threat Analysis Visualizations" style={{ marginBottom: 18 }}>
      <div className="threat-analysis-top-grid">
        {/* 1. Threat Activity Over Time */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <Activity size={16} style={{ color: 'var(--accent-primary)' }} />
                Threat Activity Over Time
              </div>
              <div className="card-subtitle">
                {dataMode === 'api'
                  ? 'Live persisted detections grouped by hour & severity'
                  : 'Simulated 24-hour detection volume by severity band'}
              </div>
            </div>
            <StatusBadge variant={dataMode === 'api' ? 'cyan' : 'info'}>
              {dataMode === 'api' ? 'LIVE TELEMETRY' : 'DEMO TELEMETRY'}
            </StatusBadge>
          </div>
          <div className="card-body" style={{ height: 250 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activitySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="threatCritGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f45d73" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#f45d73" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="threatHighGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f5b84b" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#f5b84b" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis dataKey="window" stroke="var(--text-muted)" fontSize={12} />
                <YAxis allowDecimals={false} stroke="var(--text-muted)" fontSize={12} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area
                  type="monotone"
                  dataKey="critical"
                  name="Critical"
                  stroke="#f45d73"
                  fill="url(#threatCritGrad)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="high"
                  name="High"
                  stroke="#f5b84b"
                  fill="url(#threatHighGrad)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="mediumLow"
                  name="Medium / Low"
                  stroke="#36e4d3"
                  fill="transparent"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Severity Distribution */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <PieIcon size={16} style={{ color: 'var(--status-critical)' }} />
                Severity Distribution
              </div>
              <div className="card-subtitle">Live session breakdown ({threats.length} demo threats)</div>
            </div>
          </div>
          <div className="card-body" style={{ height: 250 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={severityData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="48%"
                  innerRadius={52}
                  outerRadius={80}
                  paddingAngle={3}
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
      </div>

      <div className="threat-analysis-bottom-grid">
        {/* 3. Threat Distribution by Category */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <BarChart3 size={16} style={{ color: 'var(--accent-primary)' }} />
                Threat Distribution by Category
              </div>
              <div className="card-subtitle">Coverage across 8 AI runtime threat classes</div>
            </div>
          </div>
          <div className="card-body" style={{ height: 265 }}>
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
                  dataKey="name"
                  width={125}
                  stroke="var(--text-secondary)"
                  fontSize={11}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" name="Threats" fill="#36e4d3" radius={[0, 4, 4, 0]} barSize={14} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Threat Status Distribution */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <BarChart3 size={16} style={{ color: 'var(--status-warning)' }} />
                Threat Status Distribution
              </div>
              <div className="card-subtitle">Reflects live investigation & resolution updates</div>
            </div>
          </div>
          <div className="card-body" style={{ height: 265 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusData} margin={{ top: 10, right: 12, left: -18, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={11} />
                <YAxis allowDecimals={false} stroke="var(--text-muted)" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" name="Alerts" radius={[4, 4, 0, 0]} barSize={32}>
                  {statusData.map((entry) => (
                    <Cell key={entry.name} fill={STATUS_COLORS[entry.name] ?? '#5b9bff'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 5. Most Frequently Affected Agents */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <BarChart3 size={16} style={{ color: 'var(--accent-violet)' }} />
                Most Frequently Affected Agents
              </div>
              <div className="card-subtitle">Demo detections grouped by autonomous agent</div>
            </div>
          </div>
          <div className="card-body" style={{ height: 265 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={agentData}
                layout="vertical"
                margin={{ top: 4, right: 18, left: 6, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" horizontal={false} />
                <XAxis type="number" allowDecimals={false} stroke="var(--text-muted)" fontSize={11} />
                <YAxis
                  type="category"
                  dataKey="agent"
                  width={118}
                  stroke="var(--text-secondary)"
                  fontSize={11}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" name="Detections" fill="#8b7cff" radius={[0, 4, 4, 0]} barSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  );
};
