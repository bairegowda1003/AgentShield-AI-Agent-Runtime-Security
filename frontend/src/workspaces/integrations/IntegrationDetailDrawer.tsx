import React from 'react';
import {
  Clock,
  Edit3,
  Link2,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { IntegrationConfig } from '@/types/domain';
import { formatShortTime, formatUtcTimestamp } from '@/utils/hash';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import { IntegrationStatusBadge, StatusBadge } from '@/components/badges/StatusBadge';

interface IntegrationDetailDrawerProps {
  integration: IntegrationConfig | null;
  testingId: string | null;
  onClose: () => void;
  onEdit: (integration: IntegrationConfig) => void;
  onTestConnection: (integration: IntegrationConfig) => Promise<void>;
  onToggleEnabled: (integration: IntegrationConfig) => void;
}

export const IntegrationDetailDrawer: React.FC<IntegrationDetailDrawerProps> = ({
  integration,
  testingId,
  onClose,
  onEdit,
  onTestConnection,
  onToggleEnabled,
}) => {
  return (
    <SlideDrawer
      open={integration !== null}
      onClose={onClose}
      title={integration ? integration.name : 'Integration Details'}
      subtitle={
        integration
          ? `${integration.providerType} · Modified ${formatShortTime(integration.lastModifiedAt)}`
          : undefined
      }
      footer={
        integration && (
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onEdit(integration)}
            >
              <Edit3 size={14} /> Edit Config
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onToggleEnabled(integration)}
            >
              <Power size={14} /> {integration.enabled ? 'Disable' : 'Enable'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={testingId === integration.id}
              onClick={() => void onTestConnection(integration)}
            >
              <RefreshCw
                size={14}
                className={testingId === integration.id ? 'spin' : undefined}
              />
              {testingId === integration.id ? 'Testing...' : 'Test Connection'}
            </button>
          </>
        )
      }
    >
      {integration && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <IntegrationStatusBadge status={integration.status} />
            <StatusBadge variant={integration.enabled ? 'success' : 'neutral'}>
              {integration.enabled ? 'ENABLED' : 'DISABLED'}
            </StatusBadge>
            <StatusBadge variant={integration.configured ? 'cyan' : 'warning'}>
              {integration.configured ? 'CONFIGURED (DEMO)' : 'UNCONFIGURED'}
            </StatusBadge>
          </div>

          <div>
            <div className="form-label" style={{ marginBottom: 4 }}>
              Purpose &amp; Overview
            </div>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              {integration.purpose}
            </p>
          </div>

          <div className="kv-grid">
            <div className="kv-item">
              <span className="kv-label">Endpoint</span>
              <span className="kv-value mono" style={{ fontSize: '0.77rem', wordBreak: 'break-all' }}>
                {integration.endpoint}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Model / Runtime</span>
              <span className="kv-value mono" style={{ fontSize: '0.77rem' }}>
                {integration.modelName || 'N/A'}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Last Health Check</span>
              <span className="kv-value mono" style={{ fontSize: '0.76rem' }}>
                {integration.lastCheckedAt
                  ? formatUtcTimestamp(integration.lastCheckedAt)
                  : 'Not yet checked'}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Last Modified</span>
              <span className="kv-value mono" style={{ fontSize: '0.76rem' }}>
                {formatUtcTimestamp(integration.lastModifiedAt)}
              </span>
            </div>
          </div>

          {/* Structured Service Configuration Details */}
          <div>
            <div className="form-label" style={{ marginBottom: 6 }}>
              Configuration Details
            </div>
            <div className="kv-grid">
              {Object.entries(integration.details).map(([k, v]) => (
                <div key={k} className="kv-item">
                  <span className="kv-label">{k}</span>
                  <span className="kv-value" style={{ fontSize: '0.79rem' }}>
                    {v}
                  </span>
                </div>
              ))}
              {integration.hasSecretField && (
                <div className="kv-item">
                  <span className="kv-label">{integration.secretLabel ?? 'Credential'}</span>
                  <span className="kv-value mono" style={{ fontSize: '0.79rem' }}>
                    {integration.maskedSecretPreview || '•••••••••••• (masked)'}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Diagnostic Status / Simulated Error */}
          <div
            style={{
              padding: 11,
              borderRadius: 'var(--radius-sm)',
              background: integration.diagnosticError
                ? 'var(--status-warning-dim)'
                : 'var(--bg-surface-secondary)',
              border: `1px solid ${
                integration.diagnosticError
                  ? 'var(--status-warning-border)'
                  : 'var(--border-default)'
              }`,
              fontSize: '0.8rem',
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: 3 }}>Diagnostic Summary</div>
            <div style={{ color: 'var(--text-secondary)' }}>{integration.healthNote}</div>
            {integration.diagnosticError && (
              <div className="mono" style={{ marginTop: 5, fontSize: '0.73rem', color: 'var(--status-warning)' }}>
                Detail: {integration.diagnosticError}
              </div>
            )}
          </div>

          {/* Dependencies */}
          <div>
            <div
              className="form-label"
              style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}
            >
              <Link2 size={13} style={{ color: 'var(--accent-primary)' }} />
              Service Dependencies
            </div>
            {integration.dependencies.length === 0 ? (
              <div style={{ fontSize: '0.79rem', color: 'var(--text-muted)' }}>
                Base infrastructure tier (no upstream service dependencies).
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {integration.dependencies.map((dep) => (
                  <span key={dep} className="badge badge-neutral">
                    {dep}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Security Considerations */}
          <div>
            <div
              className="form-label"
              style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}
            >
              <ShieldCheck size={14} style={{ color: 'var(--accent-primary)' }} />
              Security Considerations
            </div>
            <ul
              style={{
                paddingLeft: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
                fontSize: '0.8rem',
                color: 'var(--text-secondary)',
              }}
            >
              {integration.securityNotes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>

          {/* Health-Check History */}
          <div>
            <div
              className="form-label"
              style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}
            >
              <Clock size={13} style={{ color: 'var(--accent-primary)' }} />
              Health-Check History (Simulated)
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {integration.healthHistory.map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <IntegrationStatusBadge status={entry.status} />
                    <span className="mono" style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                      {entry.responseTimeMs !== null ? `${entry.responseTimeMs} ms · ` : ''}
                      {formatShortTime(entry.timestamp)}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
                    {entry.summary}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.74rem',
              color: 'var(--text-muted)',
            }}
          >
            <ShieldAlert size={13} />
            Configuration edits and connection checks operate on session-local demonstration state only.
          </div>
        </div>
      )}
    </SlideDrawer>
  );
};
