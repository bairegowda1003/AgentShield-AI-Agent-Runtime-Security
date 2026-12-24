import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import type { DeploymentEnvKey, EnvVariableConfig } from '@/types/domain';
import { formatShortTime } from '@/utils/hash';
import { StatusBadge } from '@/components/badges/StatusBadge';
import { validateEnvironmentVariables } from './integrationsConstants';

interface EnvironmentConfigSectionProps {
  deploymentEnv: DeploymentEnvKey;
  onSelectEnv: (env: DeploymentEnvKey) => void;
  envVars: EnvVariableConfig[];
  onChangeVar: (env: DeploymentEnvKey, key: string, value: string) => void;
  onResetEnv: (env: DeploymentEnvKey) => void;
  onValidate: () => void;
  lastValidatedAt: string;
}

const ENV_TABS: { key: DeploymentEnvKey; label: string }[] = [
  { key: 'development', label: 'Development' },
  { key: 'staging', label: 'Staging' },
  { key: 'production', label: 'Production' },
];

export const EnvironmentConfigSection: React.FC<EnvironmentConfigSectionProps> = ({
  deploymentEnv,
  onSelectEnv,
  envVars,
  onChangeVar,
  onResetEnv,
  onValidate,
  lastValidatedAt,
}) => {
  const report = useMemo(
    () => validateEnvironmentVariables(deploymentEnv, envVars),
    [deploymentEnv, envVars]
  );

  return (
    <section className="card" aria-label="Environment Configuration" style={{ marginBottom: 18 }}>
      <div className="card-header">
        <div className="card-title-wrap">
          <div className="card-title">
            <Sliders size={17} style={{ color: 'var(--accent-primary)' }} />
            Environment Configuration ({deploymentEnv.toUpperCase()})
          </div>
          <div className="card-subtitle">
            Session-local demonstration environment profiles — does not modify host machine `.env` files
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <div className="tabs-bar" role="group" aria-label="Select deployment environment profile">
            {ENV_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`tab-btn ${deploymentEnv === tab.key ? 'active' : ''}`}
                onClick={() => onSelectEnv(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button type="button" className="btn btn-primary btn-sm" onClick={onValidate}>
            <ShieldCheck size={14} /> Validate Config
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onResetEnv(deploymentEnv)}
          >
            <RotateCcw size={14} /> Reset Demo Config
          </button>
        </div>
      </div>

      <div className="card-body">
        {/* Validation Summary Strip */}
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 'var(--radius-sm)',
            background:
              report.missingKeys.length > 0
                ? 'var(--status-critical-bg)'
                : report.warnings.length > 0
                  ? 'var(--status-warning-dim)'
                  : 'var(--status-success-bg)',
            border: `1px solid ${
              report.missingKeys.length > 0
                ? 'var(--status-critical-border)'
                : report.warnings.length > 0
                  ? 'var(--status-warning-border)'
                  : 'var(--status-success-border)'
            }`,
            marginBottom: 14,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: '0.82rem' }}>
            {report.missingKeys.length > 0 || report.warnings.length > 0 ? (
              <AlertTriangle size={16} style={{ color: 'var(--status-warning)', flexShrink: 0, marginTop: 2 }} />
            ) : (
              <CheckCircle2 size={16} style={{ color: 'var(--status-success)', flexShrink: 0, marginTop: 2 }} />
            )}
            <div>
              <strong>
                Validation Summary ({report.configuredCount}/{report.totalCount} variables configured):
              </strong>{' '}
              {report.missingKeys.length > 0
                ? `Missing required variables: ${report.missingKeys.join(', ')}. `
                : 'All required variables populated. '}
              {report.warnings.length > 0
                ? report.warnings.join(' ')
                : 'Zero invalid settings detected in this session profile.'}
            </div>
          </div>

          <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
            Validated {formatShortTime(lastValidatedAt)}
          </span>
        </div>

        {/* Desktop Table */}
        <div className="table-container desktop-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Variable</th>
                <th>Description</th>
                <th>Requirement</th>
                <th>Sensitivity</th>
                <th>Status</th>
                <th>Session Value (Editable Non-Secrets)</th>
              </tr>
            </thead>
            <tbody>
              {envVars.map((v) => {
                const st = report.states[v.key];
                const badgeVariant =
                  st?.status === 'CONFIGURED'
                    ? 'success'
                    : st?.status === 'MASKED'
                      ? 'cyan'
                      : st?.status === 'INVALID'
                        ? 'critical'
                        : v.required
                          ? 'critical'
                          : 'warning';

                return (
                  <tr key={v.key}>
                    <td>
                      <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
                        {v.key}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', maxWidth: 290 }}>
                      {v.description}
                    </td>
                    <td>
                      <StatusBadge variant={v.required ? 'info' : 'neutral'}>
                        {v.required ? 'REQUIRED' : 'OPTIONAL'}
                      </StatusBadge>
                    </td>
                    <td>
                      {v.sensitive ? (
                        <StatusBadge variant="warning">
                          <Lock size={10} /> MASKED
                        </StatusBadge>
                      ) : (
                        <StatusBadge variant="neutral">PUBLIC SAFE</StatusBadge>
                      )}
                    </td>
                    <td>
                      <StatusBadge variant={badgeVariant}>{st?.status ?? 'CONFIGURED'}</StatusBadge>
                      {st?.issue && (
                        <div style={{ fontSize: '0.71rem', color: 'var(--status-warning)', marginTop: 3 }}>
                          {st.issue}
                        </div>
                      )}
                    </td>
                    <td style={{ minWidth: 230 }}>
                      {v.sensitive ? (
                        <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {v.value}
                        </span>
                      ) : (
                        <input
                          type="text"
                          className="input mono"
                          value={v.value}
                          onChange={(e) => onChangeVar(deploymentEnv, v.key, e.target.value)}
                          placeholder={v.required ? 'Required value...' : 'Optional endpoint...'}
                          aria-label={`Session value for ${v.key}`}
                          style={{ padding: '6px 9px', fontSize: '0.77rem' }}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards (shown only below 768px via components.css .mobile-card-list) */}
        <div className="mobile-card-list">
          {envVars.map((v) => {
            const st = report.states[v.key];
            return (
              <div key={v.key} className="mobile-data-card">
                <div className="mobile-data-card-header">
                  <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
                    {v.key}
                  </span>
                  <StatusBadge
                    variant={
                      st?.status === 'CONFIGURED'
                        ? 'success'
                        : st?.status === 'MASKED'
                          ? 'cyan'
                          : 'warning'
                    }
                  >
                    {st?.status ?? 'CONFIGURED'}
                  </StatusBadge>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {v.description}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <StatusBadge variant={v.required ? 'info' : 'neutral'}>
                    {v.required ? 'REQUIRED' : 'OPTIONAL'}
                  </StatusBadge>
                  <StatusBadge variant={v.sensitive ? 'warning' : 'neutral'}>
                    {v.sensitive ? 'MASKED SECRET' : 'PUBLIC SAFE'}
                  </StatusBadge>
                </div>
                {v.sensitive ? (
                  <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    {v.value}
                  </div>
                ) : (
                  <input
                    type="text"
                    className="input mono"
                    value={v.value}
                    onChange={(e) => onChangeVar(deploymentEnv, v.key, e.target.value)}
                    aria-label={`Mobile value for ${v.key}`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
