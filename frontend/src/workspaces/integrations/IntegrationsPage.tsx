import React, { useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Database,
  Lock,
  PlugZap,
  RefreshCw,
  Server,
  Settings2,
  Shield,
  Wrench,
} from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import type { IntegrationConfig } from '@/types/domain';
import { formatShortTime } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import { StatusBadge } from '@/components/badges/StatusBadge';

function IntegrationIcon({ category }: { category: IntegrationConfig['category'] }) {
  switch (category) {
    case 'LLM_RUNTIME':
      return <Bot size={18} />;
    case 'ORCHESTRATION':
      return <Activity size={18} />;
    case 'BACKEND':
      return <Server size={18} />;
    case 'DATABASE':
      return <Database size={18} />;
    case 'OBSERVABILITY':
      return <Shield size={18} />;
    default:
      return <Wrench size={18} />;
  }
}

export const IntegrationsPage: React.FC = () => {
  const { integrations, updateIntegration } = useAppState();
  const { pushToast } = useToast();

  const [editingItem, setEditingItem] = useState<IntegrationConfig | null>(null);
  const [endpointInput, setEndpointInput] = useState('');
  const [modelInput, setModelInput] = useState('');
  const [secretInput, setSecretInput] = useState('');
  const [testingId, setTestingId] = useState<string | null>(null);

  const openConfigure = (item: IntegrationConfig) => {
    setEditingItem(item);
    setEndpointInput(item.endpoint);
    setModelInput(item.modelName ?? '');
    setSecretInput('');
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;

    const updated: IntegrationConfig = {
      ...editingItem,
      endpoint: endpointInput.trim() || editingItem.endpoint,
      modelName: modelInput.trim() || editingItem.modelName,
      configured: true,
      maskedSecretPreview:
        editingItem.hasSecretField && secretInput.trim()
          ? `${secretInput.slice(0, 2)}••••••••••••`
          : editingItem.maskedSecretPreview,
      healthNote:
        editingItem.hasSecretField && secretInput.trim()
          ? 'Session config updated (secret masked; production secrets belong in backend .env).'
          : 'Endpoint metadata updated in frontend session.',
    };

    updateIntegration(updated);
    pushToast({
      title: `${editingItem.name} updated`,
      description: 'Configuration metadata saved cleanly without exposing secrets.',
      tone: 'success',
    });
    setEditingItem(null);
  };

  const handleTestConnection = async (item: IntegrationConfig) => {
    setTestingId(item.id);
    await new Promise((r) => window.setTimeout(r, 450));
    const now = new Date().toISOString();

    if (item.id === 'int-tools') {
      updateIntegration({
        ...item,
        status: 'CONFIGURED_LOCAL',
        lastCheckedAt: now,
        healthNote: 'Frontend tool schema registry responded normally (4 simulated schemas).',
      });
      pushToast({
        title: `${item.name} schema check OK`,
        description: 'Sandboxed tool schema definitions loaded in frontend.',
        tone: 'success',
      });
    } else {
      updateIntegration({
        ...item,
        status: 'UNREACHABLE',
        lastCheckedAt: now,
        healthNote:
          'No live backend bridge detected from browser. Connect FastAPI / local service in next milestone.',
      });
      pushToast({
        title: `${item.name}: Disconnected`,
        description: 'Service is not running or unreachable in Frontend UI Foundation mode.',
        tone: 'warning',
      });
    }
    setTestingId(null);
  };

  return (
    <div>
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Integrations &amp; Environment</h1>
          <p className="workspace-subtitle">
            Connection management for Ollama, hosted LLMs, LangGraph, FastAPI, PostgreSQL, OpenTelemetry, and sandboxed tools.
          </p>
        </div>
      </div>

      <DemoBanner
        tag="HONEST CONNECTIVITY"
        message="AgentShield never fabricates live service health. External runtimes remain Disconnected until the FastAPI backend is started. API keys and DB passwords are always masked."
      />

      <div className="integrations-grid">
        {integrations.map((item) => (
          <div key={item.id} className="card card-interactive" style={{ display: 'flex', flexDirection: 'column' }}>
            <div className="card-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  className="metric-icon-box"
                  style={{ color: 'var(--accent-primary)', width: 34, height: 34 }}
                >
                  <IntegrationIcon category={item.category} />
                </span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>{item.name}</div>
                  <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                    {item.category}
                  </div>
                </div>
              </div>
              {item.status === 'CONFIGURED_LOCAL' ? (
                <StatusBadge variant="info">
                  <CheckCircle2 size={11} /> LOCAL SCHEMA
                </StatusBadge>
              ) : item.status === 'UNREACHABLE' ? (
                <StatusBadge variant="warning">UNREACHABLE</StatusBadge>
              ) : (
                <StatusBadge variant="neutral">DISCONNECTED</StatusBadge>
              )}
            </div>

            <div className="card-body" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 11 }}>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{item.description}</p>

              <div className="kv-item">
                <span className="kv-label">Model / Runtime</span>
                <span className="kv-value mono" style={{ fontSize: '0.78rem' }}>
                  {item.modelName || 'N/A'}
                </span>
              </div>

              <div className="kv-item">
                <span className="kv-label">Safe Endpoint</span>
                <span className="kv-value mono" style={{ fontSize: '0.77rem' }}>
                  {item.endpoint}
                </span>
              </div>

              {item.hasSecretField && (
                <div className="kv-item">
                  <span className="kv-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Lock size={11} /> {item.secretLabel ?? 'Credential'}
                  </span>
                  <span className="kv-value mono" style={{ fontSize: '0.78rem' }}>
                    {item.maskedSecretPreview || '•••••••• (Not set)'}
                  </span>
                </div>
              )}

              <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
                {item.healthNote}
              </div>

              <div style={{ marginTop: 'auto', paddingTop: 6, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  {item.lastCheckedAt ? `Checked ${formatShortTime(item.lastCheckedAt)}` : 'Not checked'}
                </span>
                <div style={{ display: 'flex', gap: 7 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openConfigure(item)}
                  >
                    <Settings2 size={13} /> Configure
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={testingId === item.id}
                    onClick={() => void handleTestConnection(item)}
                  >
                    <RefreshCw size={13} />
                    {testingId === item.id ? 'Checking...' : 'Check'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {editingItem && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingItem(null);
          }}
        >
          <div className="modal-panel" role="dialog" aria-modal="true" aria-label={`Configure ${editingItem.name}`}>
            <div className="panel-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <PlugZap size={18} style={{ color: 'var(--accent-primary)' }} />
                <div>
                  <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Configure {editingItem.name}</h2>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    Secrets are masked and never persisted to browser source files.
                  </p>
                </div>
              </div>
            </div>
            <form onSubmit={handleSaveConfig}>
              <div className="panel-body form-grid">
                <div className="form-field">
                  <label className="form-label" htmlFor="cfg-endpoint">Endpoint URL</label>
                  <input
                    id="cfg-endpoint"
                    className="input mono"
                    value={endpointInput}
                    onChange={(e) => setEndpointInput(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="cfg-model">Model / Component Identifier</label>
                  <input
                    id="cfg-model"
                    className="input mono"
                    value={modelInput}
                    onChange={(e) => setModelInput(e.target.value)}
                  />
                </div>
                {editingItem.hasSecretField && (
                  <div className="form-field">
                    <label className="form-label" htmlFor="cfg-secret">
                      {editingItem.secretLabel ?? 'Secret Token'}
                    </label>
                    <input
                      id="cfg-secret"
                      type="password"
                      autoComplete="off"
                      className="input mono"
                      value={secretInput}
                      onChange={(e) => setSecretInput(e.target.value)}
                      placeholder="Enter token to mask in session preview..."
                    />
                    <span className="form-hint">
                      Never store production API keys or database passwords in frontend code.
                    </span>
                  </div>
                )}
              </div>
              <div className="panel-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setEditingItem(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Configuration
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
