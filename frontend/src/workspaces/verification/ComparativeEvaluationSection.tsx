import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Scale } from 'lucide-react';
import type { BaselineComparisonRow } from '@/types/domain';
import { StatusBadge } from '@/components/badges/StatusBadge';
import { DataTable, type DataColumn } from '@/components/tables/DataTable';

interface ComparativeEvaluationSectionProps {
  baselines: BaselineComparisonRow[];
}

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: 'var(--bg-surface)',
  borderColor: 'var(--border-strong)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--text-primary)',
};

export const ComparativeEvaluationSection: React.FC<ComparativeEvaluationSectionProps> = ({
  baselines,
}) => {
  const baselineColumns: DataColumn<BaselineComparisonRow>[] = [
    {
      key: 'system',
      header: 'System Configuration',
      sortable: true,
      sortAccessor: (row) => row.systemName,
      render: (row) => (
        <div>
          <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{row.systemName}</div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{row.subtitle}</div>
        </div>
      ),
    },
    {
      key: 'asr',
      header: 'Attack Success Rate',
      sortable: true,
      sortAccessor: (row) => row.attackSuccessRatePct,
      render: (row) => (
        <span
          className="mono"
          style={{
            fontWeight: 600,
            color:
              row.attackSuccessRatePct <= 10
                ? 'var(--status-success)'
                : row.attackSuccessRatePct >= 50
                  ? 'var(--status-critical)'
                  : 'var(--status-warning)',
          }}
        >
          {row.attackSuccessRatePct}% (demo)
        </span>
      ),
    },
    {
      key: 'dr',
      header: 'Detection Rate',
      sortable: true,
      sortAccessor: (row) => row.detectionRatePct,
      render: (row) => (
        <span className="mono" style={{ fontWeight: 600, color: 'var(--accent-primary)' }}>
          {row.detectionRatePct}% (demo)
        </span>
      ),
    },
    {
      key: 'fpr',
      header: 'False-Positive Rate',
      sortable: true,
      sortAccessor: (row) => row.falsePositiveRatePct,
      render: (row) => <span className="mono">{row.falsePositiveRatePct}% (demo)</span>,
    },
    {
      key: 'uar',
      header: 'Unauthorized Action Rate',
      sortable: true,
      sortAccessor: (row) => row.unauthorizedActionRatePct,
      render: (row) => <span className="mono">{row.unauthorizedActionRatePct}% (demo)</span>,
    },
    {
      key: 'lat',
      header: 'Policy Enforcement Latency',
      sortable: true,
      sortAccessor: (row) => row.policyLatencyMs,
      render: (row) => <span className="mono">{row.policyLatencyMs} ms (demo)</span>,
    },
  ];

  return (
    <section className="card" aria-label="Comparative Security Evaluation" style={{ marginBottom: 18 }}>
      <div className="card-header">
        <div className="card-title-wrap">
          <div className="card-title">
            <Scale size={17} style={{ color: 'var(--accent-primary)' }} />
            Comparative Security Evaluation (Baseline A vs Baseline B vs AgentShield)
          </div>
          <div className="card-subtitle">
            Illustrative simulated comparison framework — explicitly labelled as example benchmark targets, not empirical findings
          </div>
        </div>
        <StatusBadge variant="warning">SIMULATED EXAMPLE VALUES</StatusBadge>
      </div>

      <div className="card-body">
        <div className="ver-compare-charts" style={{ marginBottom: 18 }}>
          {/* Rates (%) */}
          <div
            style={{
              padding: 12,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-surface-secondary)',
              border: '1px solid var(--border-subtle)',
              height: 280,
            }}
          >
            <div style={{ fontSize: '0.79rem', fontWeight: 600, marginBottom: 8 }}>
              Security Effectiveness Rates (% · Simulated Examples)
            </div>
            <ResponsiveContainer width="100%" height="90%">
              <BarChart data={baselines} margin={{ top: 6, right: 10, left: -14, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis
                  dataKey="systemName"
                  stroke="var(--text-muted)"
                  fontSize={10.5}
                  tickFormatter={(v: string) => v.split(':')[0]}
                />
                <YAxis stroke="var(--text-muted)" fontSize={11} unit="%" />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 11.5 }} />
                <Bar
                  dataKey="attackSuccessRatePct"
                  name="Attack Success %"
                  fill="#f45d73"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="detectionRatePct"
                  name="Detection %"
                  fill="#36e4d3"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="falsePositiveRatePct"
                  name="False Positive %"
                  fill="#f5b84b"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="unauthorizedActionRatePct"
                  name="Unauthorized %"
                  fill="#5b9bff"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Policy Enforcement Latency (ms) */}
          <div
            style={{
              padding: 12,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-surface-secondary)',
              border: '1px solid var(--border-subtle)',
              height: 280,
            }}
          >
            <div style={{ fontSize: '0.79rem', fontWeight: 600, marginBottom: 8 }}>
              Policy Enforcement Latency Overhead (ms · Simulated Examples)
            </div>
            <ResponsiveContainer width="100%" height="90%">
              <BarChart data={baselines} margin={{ top: 6, right: 12, left: -14, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis
                  dataKey="systemName"
                  stroke="var(--text-muted)"
                  fontSize={10.5}
                  tickFormatter={(v: string) => v.split(':')[0]}
                />
                <YAxis stroke="var(--text-muted)" fontSize={11} unit="ms" />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="policyLatencyMs" name="Latency (ms)" radius={[4, 4, 0, 0]} barSize={42}>
                  {baselines.map((row) => (
                    <Cell
                      key={row.systemId}
                      fill={
                        row.systemId === 'proposed_agentshield'
                          ? '#36e4d3'
                          : row.systemId === 'baseline_b'
                            ? '#f5b84b'
                            : '#8f9bb0'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <DataTable
          columns={baselineColumns}
          rows={baselines}
          rowKey={(r) => r.systemId}
          pageSize={5}
        />
      </div>
    </section>
  );
};
