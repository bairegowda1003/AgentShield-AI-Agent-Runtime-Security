import React from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Eye,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { IntegrationConfig } from '@/types/domain';
import { formatShortTime } from '@/utils/hash';
import { IntegrationStatusBadge, StatusBadge } from '@/components/badges/StatusBadge';
import { DataTable, type DataColumn } from '@/components/tables/DataTable';
import type { SecurityCheckItem } from './integrationsConstants';

interface DiagnosticsAndChecklistSectionProps {
  integrations: IntegrationConfig[];
  testingId: string | null;
  runningAll: boolean;
  onRunAllChecks: () => Promise<void>;
  onTestOne: (integration: IntegrationConfig) => Promise<void>;
  onInspectIntegration: (integration: IntegrationConfig) => void;
  checklist: SecurityCheckItem[];
}

export const DiagnosticsAndChecklistSection: React.FC<
  DiagnosticsAndChecklistSectionProps
> = ({
  integrations,
  testingId,
  runningAll,
  onRunAllChecks,
  onTestOne,
  onInspectIntegration,
  checklist,
}) => {
  const columns: DataColumn<IntegrationConfig>[] = [
    {
      key: 'name',
      header: 'Service',
      sortable: true,
      sortAccessor: (r) => r.name,
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>{row.name}</div>
          <div className="mono" style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
            {row.providerType}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Connection Status',
      sortable: true,
      sortAccessor: (r) => r.status,
      render: (row) => <IntegrationStatusBadge status={row.status} />,
    },
    {
      key: 'latency',
      header: 'Simulated Latency',
      sortable: true,
      sortAccessor: (r) => r.responseTimeMs ?? 9999,
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
          {row.responseTimeMs !== null ? `${row.responseTimeMs} ms (demo)` : '—'}
        </span>
      ),
    },
    {
      key: 'lastChecked',
      header: 'Last Check Time',
      sortable: true,
      sortAccessor: (r) => r.lastCheckedAt ?? '',
      render: (row) => (
        <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
          {row.lastCheckedAt ? formatShortTime(row.lastCheckedAt) : 'Not checked'}
        </span>
      ),
    },
    {
      key: 'diagnostic',
      header: 'Diagnostic Output / Simulated Error',
      hideOnMobile: true,
      render: (row) => (
        <div style={{ maxWidth: 330, fontSize: '0.77rem' }}>
          <div style={{ color: 'var(--text-secondary)' }}>{row.healthNote}</div>
          {row.diagnosticError && (
            <div className="mono" style={{ fontSize: '0.71rem', color: 'var(--status-warning)', marginTop: 2 }}>
              {row.diagnosticError}
            </div>
          )}
        </div>
      ),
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
            onClick={() => onInspectIntegration(row)}
          >
            <Eye size={13} /> Details
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={testingId === row.id || runningAll}
            onClick={() => void onTestOne(row)}
          >
            <RefreshCw size={13} className={testingId === row.id ? 'spin' : undefined} />
            Test
          </button>
        </div>
      ),
    },
  ];

  const passCount = checklist.filter((c) => c.status === 'PASS').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, marginBottom: 18 }}>
      {/* Section 6: Connection Diagnostics */}
      <section className="card" aria-label="Connection Diagnostics">
        <div className="card-header">
          <div className="card-title-wrap">
            <div className="card-title">
              <Activity size={17} style={{ color: 'var(--accent-primary)' }} />
              Connection Diagnostics (Deterministic Simulation)
            </div>
            <div className="card-subtitle">
              Verifies configuration readiness locally without issuing real network calls or claiming live backend connectivity
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <StatusBadge variant="info">SIMULATED PROBES</StatusBadge>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={runningAll}
              onClick={() => void onRunAllChecks()}
            >
              <RefreshCw size={14} className={runningAll ? 'spin' : undefined} />
              {runningAll ? 'Running Health Checks...' : 'Run All Health Checks'}
            </button>
          </div>
        </div>

        <div className="card-body">
          <DataTable
            columns={columns}
            rows={integrations}
            rowKey={(r) => r.id}
            pageSize={6}
            onRowClick={(r) => onInspectIntegration(r)}
            renderMobileCard={(row) => (
              <div className="mobile-data-card">
                <div className="mobile-data-card-header">
                  <strong style={{ fontSize: '0.88rem' }}>{row.name}</strong>
                  <IntegrationStatusBadge status={row.status} />
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {row.healthNote}
                </div>
                {row.diagnosticError && (
                  <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--status-warning)' }}>
                    {row.diagnosticError}
                  </div>
                )}
                <div className="mobile-data-card-grid">
                  <div>
                    <div className="mobile-data-field-label">Simulated Latency</div>
                    <div className="mono">
                      {row.responseTimeMs !== null ? `${row.responseTimeMs} ms` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="mobile-data-field-label">Last Checked</div>
                    <div className="mono">
                      {row.lastCheckedAt ? formatShortTime(row.lastCheckedAt) : 'Not checked'}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onInspectIntegration(row)}
                  >
                    <Eye size={13} /> Details
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={testingId === row.id || runningAll}
                    onClick={() => void onTestOne(row)}
                  >
                    <RefreshCw size={13} className={testingId === row.id ? 'spin' : undefined} />
                    Test Connection
                  </button>
                </div>
              </div>
            )}
          />
        </div>
      </section>

      {/* Section 9: Security and Configuration Validation Checklist */}
      <section className="card" aria-label="Security Configuration Checklist">
        <div className="card-header">
          <div className="card-title-wrap">
            <div className="card-title">
              <ShieldCheck size={17} style={{ color: 'var(--status-success)' }} />
              Security &amp; Configuration Validation Checklist ({passCount}/{checklist.length} Passed)
            </div>
            <div className="card-subtitle">
              Demonstration configuration hygiene assertions reflecting active session settings — not formal security certification
            </div>
          </div>
          <StatusBadge variant="warning">DEMO CONFIG CHECKS</StatusBadge>
        </div>

        <div className="card-body">
          <div className="int-checklist-grid">
            {checklist.map((item) => {
              const badgeVariant =
                item.status === 'PASS'
                  ? 'success'
                  : item.status === 'WARNING'
                    ? 'warning'
                    : 'critical';
              const badgeLabel =
                item.status === 'NOT_CONFIGURED' ? 'NOT CONFIGURED' : item.status;

              return (
                <div
                  key={item.id}
                  style={{
                    padding: 12,
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-surface-secondary)',
                    border: '1px solid var(--border-default)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontWeight: 600,
                        fontSize: '0.82rem',
                      }}
                    >
                      {item.status === 'PASS' ? (
                        <CheckCircle2 size={15} style={{ color: 'var(--status-success)', flexShrink: 0 }} />
                      ) : item.status === 'WARNING' ? (
                        <AlertTriangle size={15} style={{ color: 'var(--status-warning)', flexShrink: 0 }} />
                      ) : (
                        <XCircle size={15} style={{ color: 'var(--status-critical)', flexShrink: 0 }} />
                      )}
                      {item.label}
                    </span>
                    <StatusBadge variant={badgeVariant}>{badgeLabel}</StatusBadge>
                  </div>
                  <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    {item.detail}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
