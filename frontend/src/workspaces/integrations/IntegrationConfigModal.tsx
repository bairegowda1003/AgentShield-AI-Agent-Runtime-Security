import React, { useEffect, useState } from 'react';
import { Lock, PlugZap, X } from 'lucide-react';
import type { IntegrationConfig } from '@/types/domain';

interface IntegrationConfigModalProps {
  integration: IntegrationConfig | null;
  onClose: () => void;
  onSave: (updated: IntegrationConfig) => void;
}

export const IntegrationConfigModal: React.FC<IntegrationConfigModalProps> = ({
  integration,
  onClose,
  onSave,
}) => {
  const [endpoint, setEndpoint] = useState('');
  const [modelName, setModelName] = useState('');
  const [secretPlaceholder, setSecretPlaceholder] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!integration) return;
    setEndpoint(integration.endpoint);
    setModelName(integration.modelName ?? '');
    setSecretPlaceholder('');
    setError(null);
  }, [integration]);

  useEffect(() => {
    if (!integration) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [integration, onClose]);

  if (!integration) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!endpoint.trim()) {
      setError('Endpoint or module reference cannot be empty.');
      return;
    }

    const maskedSecret =
      integration.hasSecretField && secretPlaceholder.trim()
        ? `${secretPlaceholder.trim().slice(0, 2)}••••••••••••(demo)`
        : integration.maskedSecretPreview;

    onSave({
      ...integration,
      endpoint: endpoint.trim(),
      modelName: modelName.trim() || integration.modelName,
      configured: true,
      maskedSecretPreview: maskedSecret,
      healthNote:
        integration.hasSecretField && secretPlaceholder.trim()
          ? 'Session demo metadata updated (secret value immediately masked and discarded).'
          : 'Configuration metadata updated in session demo state.',
    });
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`Configure ${integration.name}`}
      >
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <PlugZap size={18} style={{ color: 'var(--accent-primary)' }} />
            <div>
              <h2 style={{ fontSize: '1.04rem', fontWeight: 700 }}>
                Edit {integration.name}
              </h2>
              <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                Updates session demonstration metadata only; secrets are masked and never saved plaintext.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="topbar-icon-btn"
            onClick={onClose}
            aria-label="Close configuration modal"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="panel-body form-grid">
            {error && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--status-critical-bg)',
                  border: '1px solid var(--status-critical-border)',
                  color: 'var(--status-critical)',
                  fontSize: '0.8rem',
                }}
              >
                {error}
              </div>
            )}

            <div className="form-field">
              <label className="form-label" htmlFor="int-cfg-endpoint">
                Endpoint / Module URI
              </label>
              <input
                id="int-cfg-endpoint"
                className="input mono"
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="int-cfg-model">
                Model / Service Version Identifier
              </label>
              <input
                id="int-cfg-model"
                className="input mono"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
              />
            </div>

            {integration.hasSecretField && (
              <div className="form-field">
                <label
                  className="form-label"
                  htmlFor="int-cfg-secret"
                  style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                >
                  <Lock size={12} /> {integration.secretLabel ?? 'Masked Credential Placeholder'}
                </label>
                <input
                  id="int-cfg-secret"
                  type="password"
                  className="input mono"
                  value={secretPlaceholder}
                  onChange={(e) => setSecretPlaceholder(e.target.value)}
                  placeholder="Optional demo placeholder (never persisted plaintext)"
                  autoComplete="off"
                />
                <span className="form-hint">
                  Current masked preview: {integration.maskedSecretPreview ?? 'Not set'}. Real secrets must stay in backend `.env` or KMS.
                </span>
              </div>
            )}
          </div>

          <div className="panel-footer">
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Save Demo Configuration
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
