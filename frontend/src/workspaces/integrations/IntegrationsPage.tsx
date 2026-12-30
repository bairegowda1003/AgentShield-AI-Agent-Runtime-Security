import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Database,
  Edit3,
  Eye,
  Lock,
  Power,
  RefreshCw,
  RotateCcw,
  Server,
  Shield,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import type { DeploymentEnvKey, IntegrationConfig } from '@/types/domain';
import { formatShortTime, formatUtcTimestamp } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import { MetricCard } from '@/components/cards/MetricCard';
import { IntegrationStatusBadge, StatusBadge } from '@/components/badges/StatusBadge';
import {
  INTEGRATION_SECTIONS,
  evaluateSecurityChecklist,
  isAttentionStatus,
  validateEnvironmentVariables,
} from './integrationsConstants';
import { EnvironmentConfigSection } from './EnvironmentConfigSection';
import { DiagnosticsAndChecklistSection } from './DiagnosticsAndChecklistSection';
import { IntegrationDependencyGraph } from './IntegrationDependencyGraph';
import { IntegrationDetailDrawer } from './IntegrationDetailDrawer';
import { IntegrationConfigModal } from './IntegrationConfigModal';

function CategoryIcon({ category }: { category: IntegrationConfig['category'] }) {
  switch (category) {
    case 'AI_PROVIDER':
    case 'LLM_RUNTIME':
      return <Bot size={17} />;
    case 'ORCHESTRATION':
      return <Activity size={17} />;
    case 'BACKEND':
      return <Server size={17} />;
    case 'DATABASE':
      return <Database size={17} />;
    case 'OBSERVABILITY':
      return <Sliders size={17} />;
    default:
      return <Shield size={17} />;
  }
}

export const IntegrationsPage: React.FC = () => {
  const {
    dataMode,
    backendConnected,
    integrationsProbe,
    registeredTools,
    agents,
    integrations,
    updateIntegration,
    toggleIntegrationEnabled,
    runIntegrationHealthCheck,
    runAllIntegrationHealthChecks,
    deploymentEnv,
    setDeploymentEnv,
    envVarsByProfile,
    updateEnvVar,
    resetEnvConfig,
    lastConfigValidatedAt,
    validateEnvConfig,
    resetDemoSession,
  } = useAppState();
  const { pushToast } = useToast();

  const [sectionFilter, setSectionFilter] = useState<'ALL' | string>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<IntegrationConfig | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [runningAllChecks, setRunningAllChecks] = useState(false);

  const selectedIntegration = useMemo(
    () => (selectedId ? integrations.find((i) => i.id === selectedId) ?? null : null),
    [integrations, selectedId]
  );

  // Sync live agent count dynamically into LangGraph / Tool Registry details display
  const hydratedIntegrations = useMemo(
    () =>
      integrations.map((item) =>
        item.id === 'int-langgraph'
          ? {
              ...item,
              details: {
                ...item.details,
                'Configured Demo Agents': `${agents.length} registered identities`,
              },
            }
          : item
      ),
    [integrations, agents.length]
  );

  const currentEnvVars = envVarsByProfile[deploymentEnv];
  const envValidation = useMemo(
    () => validateEnvironmentVariables(deploymentEnv, currentEnvVars),
    [deploymentEnv, currentEnvVars]
  );
  const securityChecklist = useMemo(
    () => evaluateSecurityChecklist(hydratedIntegrations, deploymentEnv, currentEnvVars),
    [hydratedIntegrations, deploymentEnv, currentEnvVars]
  );

  const summary = useMemo(() => {
    const configured = hydratedIntegrations.filter((i) => i.configured).length;
    const healthyLocal = hydratedIntegrations.filter(
      (i) => i.status === 'CONFIGURED_LOCAL' || i.status === 'CONNECTED'
    ).length;
    const attention = hydratedIntegrations.filter((i) => isAttentionStatus(i.status)).length;
    const passedChecks = securityChecklist.filter((c) => c.status === 'PASS').length;
    return { configured, healthyLocal, attention, passedChecks };
  }, [hydratedIntegrations, securityChecklist]);

  const visibleSections = useMemo(
    () =>
      sectionFilter === 'ALL'
        ? INTEGRATION_SECTIONS
        : INTEGRATION_SECTIONS.filter((s) => s.key === sectionFilter),
    [sectionFilter]
  );

  const handleTestOne = async (item: IntegrationConfig) => {
    setTestingId(item.id);
    try {
      const updated = await runIntegrationHealthCheck(item.id);
      if (!updated) return;
      pushToast({
        title: `${item.name}: ${updated.status}`,
        description: updated.healthNote,
        tone: updated.status === 'CONNECTED' || updated.status === 'CONFIGURED_LOCAL' ? 'success' : 'warning',
      });
    } catch (err: unknown) {
      pushToast({
        title: `Health Check Failed`,
        description: err instanceof Error ? err.message : 'Backend probe failed.',
        tone: 'error',
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleRunAllChecks = async () => {
    if (runningAllChecks) return;
    setRunningAllChecks(true);
    try {
      await runAllIntegrationHealthChecks();
      pushToast({
        title: dataMode === 'api' ? 'Live Infrastructure Probes Complete' : 'Deterministic Diagnostics Complete',
        description:
          dataMode === 'api'
            ? 'Refreshed live connectivity status for Backend API, SQLite DB, Gateway, Tool Registry, and Ollama.'
            : 'Updated all integration checks in session state.',
        tone: dataMode === 'api' ? 'success' : 'info',
      });
    } catch (err: unknown) {
      pushToast({
        title: 'Probe Failed',
        description: err instanceof Error ? err.message : 'Unable to probe backend integrations.',
        tone: 'error',
      });
    } finally {
      setRunningAllChecks(false);
    }
  };

  const handleSaveModal = (updated: IntegrationConfig) => {
    updateIntegration(updated);
    setEditingItem(null);
    pushToast({
      title: `${updated.name} session metadata saved`,
      description: 'Updated local demonstration configuration without exposing secrets.',
      tone: 'info',
    });
  };

  const handleToggleEnabled = (item: IntegrationConfig) => {
    toggleIntegrationEnabled(item.id);
    pushToast({
      title: `${item.name} ${item.enabled ? 'disabled' : 'enabled'} (demo state)`,
      description: 'Updated session integration toggle.',
      tone: 'info',
    });
  };

  const handleValidateConfig = () => {
    validateEnvConfig();
    pushToast({
      title: `Validated ${deploymentEnv} configuration`,
      description:
        envValidation.missingKeys.length > 0
          ? `Missing required keys: ${envValidation.missingKeys.join(', ')}`
          : envValidation.warnings.length > 0
            ? `${envValidation.warnings.length} configuration warning(s) flagged.`
            : 'All required environment variables populated in demo profile.',
      tone:
        envValidation.missingKeys.length > 0
          ? 'error'
          : envValidation.warnings.length > 0
            ? 'warning'
            : 'info',
    });
  };

  const handleResetAllDemo = () => {
    resetDemoSession();
    pushToast({
      title: 'Demo Environment State Restored',
      description: 'All integration cards and environment variable profiles reset to initial defaults.',
      tone: 'info',
    });
  };

  return (
    <div>
      {/* Workspace Header */}
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Integrations &amp; Environment</h1>
          <p className="workspace-subtitle">
            Configure and monitor the infrastructure, AI providers and security services that power AgentShield.
          </p>
          <div className="command-status-strip">
            <span className="status-pill">
              <span
                className="status-dot"
                style={{
                  background:
                    dataMode === 'api'
                      ? backendConnected
                        ? 'var(--status-success)'
                        : 'var(--status-critical)'
                      : 'var(--status-warning)',
                }}
              />
              {dataMode === 'api'
                ? backendConnected
                  ? 'LIVE BACKEND CONNECTED'
                  : 'BACKEND DISCONNECTED'
                : 'DEMO MODE (No Live Backend)'}
            </span>
            <span className="status-pill">
              Profile:{' '}
              <strong className="mono">
                {(dataMode === 'api'
                  ? integrationsProbe?.environment || 'development'
                  : deploymentEnv
                ).toUpperCase()}
              </strong>
            </span>
            <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Last checked:{' '}
              {formatUtcTimestamp(
                dataMode === 'api'
                  ? integrationsProbe?.checkedAt || lastConfigValidatedAt
                  : lastConfigValidatedAt
              )}
            </span>
          </div>
        </div>

        <div className="workspace-actions">
          {dataMode === 'demo' && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleResetAllDemo}
            >
              <RotateCcw size={14} /> Reset Demo State
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={runningAllChecks}
            onClick={() => void handleRunAllChecks()}
          >
            <RefreshCw size={14} className={runningAllChecks ? 'spin' : undefined} />
            {runningAllChecks ? 'Running Live Probes...' : 'Run All Health Checks'}
          </button>
        </div>
      </div>

      {dataMode === 'demo' && (
        <DemoBanner
          tag="DEMO MODE / HONEST CONNECTIVITY"
          message="AgentShield is running in offline DEMO MODE. Connection checks reflect session simulation only."
        />
      )}

      {/* Section 3: Workspace Overview KPIs */}
      <div className="kpi-5-grid">
        <MetricCard
          label="Configured (Demo)"
          value={summary.configured}
          subtitle={`Out of ${hydratedIntegrations.length} platform services`}
          icon={Sliders}
          tone="cyan"
        />
        <MetricCard
          label="Healthy / Demo Ready"
          value={summary.healthyLocal}
          subtitle="Frontend modules responsive"
          icon={CheckCircle2}
          tone="success"
        />
        <MetricCard
          label="Attention Required"
          value={summary.attention}
          subtitle="Disconnected / Unconfigured / Degraded"
          icon={AlertTriangle}
          tone="warning"
        />
        <MetricCard
          label="Env Vars Ready"
          value={envValidation.configuredCount}
          subtitle={`Out of ${envValidation.totalCount} in ${deploymentEnv}`}
          icon={Server}
          tone="violet"
        />
        <MetricCard
          label="Checklist Passed"
          value={summary.passedChecks}
          subtitle={`Out of ${securityChecklist.length} demo checks`}
          icon={ShieldCheck}
          tone="default"
        />
      </div>

      {/* Category Filter Strip for Sections A–F */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 16,
        }}
      >
        <div className="tabs-bar" role="group" aria-label="Filter integration service sections">
          <button
            type="button"
            className={`tab-btn ${sectionFilter === 'ALL' ? 'active' : ''}`}
            onClick={() => setSectionFilter('ALL')}
          >
            All Services ({hydratedIntegrations.length})
          </button>
          {INTEGRATION_SECTIONS.map((sec) => (
            <button
              key={sec.key}
              type="button"
              className={`tab-btn ${sectionFilter === sec.key ? 'active' : ''}`}
              onClick={() => setSectionFilter(sec.key)}
            >
              {sec.code}. {sec.title}
            </button>
          ))}
        </div>
      </div>

      {/* Section 4: Integration Cards Grouped A–F */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginBottom: 22 }}>
        {visibleSections.map((group) => {
          const items = hydratedIntegrations.filter((i) => i.category === group.key);
          if (items.length === 0) return null;

          return (
            <section key={group.key} aria-label={group.title}>
              <div style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="badge badge-cyan mono">{group.code}</span>
                  <h2 style={{ fontSize: '0.98rem', fontWeight: 700 }}>{group.title}</h2>
                </div>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  {group.subtitle}
                </p>
              </div>

              <div className="integrations-grid">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="card card-interactive"
                    style={{ display: 'flex', flexDirection: 'column', cursor: 'pointer' }}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <div className="card-header">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <span
                          className="metric-icon-box"
                          style={{ color: 'var(--accent-primary)', width: 34, height: 34, flexShrink: 0 }}
                        >
                          <CategoryIcon category={item.category} />
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{item.name}</div>
                          <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                            {item.providerType}
                          </div>
                        </div>
                      </div>
                      <IntegrationStatusBadge status={item.status} />
                    </div>

                    <div
                      className="card-body"
                      style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 9 }}
                    >
                      <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {item.description}
                      </p>

                      {/* Structured Configuration Summary */}
                      <div
                        className={
                          items.length === 1 ? 'integration-single-details' : undefined
                        }
                        style={
                          items.length === 1
                            ? undefined
                            : { display: 'grid', gridTemplateColumns: '1fr', gap: 6 }
                        }
                      >
                        <div className="kv-item">
                          <span className="kv-label">Endpoint</span>
                          <span
                            className="kv-value mono"
                            style={{ fontSize: '0.74rem', wordBreak: 'break-all' }}
                          >
                            {item.endpoint}
                          </span>
                        </div>
                        {Object.entries(item.details)
                          .slice(0, items.length === 1 ? 6 : 4)
                          .map(([label, val]) => (
                            <div key={label} className="kv-item">
                              <span className="kv-label">{label}</span>
                              <span className="kv-value" style={{ fontSize: '0.77rem' }}>
                                {val}
                              </span>
                            </div>
                          ))}
                      </div>

                      {item.hasSecretField && (
                        <div className="kv-item">
                          <span className="kv-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Lock size={11} /> {item.secretLabel ?? 'Credential'}
                          </span>
                          <span className="kv-value mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {item.maskedSecretPreview || '[MASKED_DEMO_PLACEHOLDER]'}
                          </span>
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <StatusBadge variant={item.enabled ? 'success' : 'neutral'}>
                          {item.enabled ? 'ENABLED' : 'DISABLED'}
                        </StatusBadge>
                        {dataMode === 'api' ? (
                          <StatusBadge variant="cyan">LIVE FASTAPI PROBE</StatusBadge>
                        ) : (
                          <StatusBadge variant={item.configured ? 'info' : 'warning'}>
                            {item.configured ? 'CONFIGURED (DEMO)' : 'NOT CONFIGURED'}
                          </StatusBadge>
                        )}
                      </div>

                      <div
                        style={{
                          marginTop: 'auto',
                          paddingTop: 8,
                          borderTop: '1px solid var(--border-subtle)',
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          {item.lastCheckedAt
                            ? `Checked ${formatShortTime(item.lastCheckedAt)}`
                            : 'Not checked'}
                        </span>

                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setSelectedId(item.id)}
                            title="View Details"
                          >
                            <Eye size={13} /> View
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setEditingItem(item)}
                            title="Edit Configuration"
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleToggleEnabled(item)}
                            title={item.enabled ? 'Disable Integration' : 'Enable Integration'}
                          >
                            <Power size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={testingId === item.id || runningAllChecks}
                            onClick={() => void handleTestOne(item)}
                          >
                            <RefreshCw
                              size={13}
                              className={testingId === item.id ? 'spin' : undefined}
                            />
                            Test
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* Section 8: Dependency & Architecture View */}
      <IntegrationDependencyGraph
        integrations={hydratedIntegrations}
        onSelectIntegration={(item) => setSelectedId(item.id)}
      />

      {/* Section 5: Environment Configuration (Redacted Safe Server Posture in Live Mode) */}
      {dataMode === 'api' && integrationsProbe ? (
        <section className="card" aria-label="Backend Safe Runtime Posture" style={{ marginBottom: 18 }}>
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <Server size={17} style={{ color: 'var(--accent-primary)' }} />
                Server Runtime Posture (Secret-Free Metadata)
              </div>
              <div className="card-subtitle">
                Live read-only FastAPI configuration summary. Signing keys, bootstrap tokens, PEP credentials, and database credentials are never exposed.
              </div>
            </div>
            <StatusBadge variant="success">{registeredTools.length} Registered Tools</StatusBadge>
          </div>
          <div className="card-body">
            <div className="kv-grid">
              {Object.entries(integrationsProbe.safePosture).map(([k, v]) => (
                <div key={k} className="kv-item">
                  <span className="kv-label">{k}</span>
                  <span className="kv-value mono">{String(v)}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : (
        <EnvironmentConfigSection
          deploymentEnv={deploymentEnv}
          onSelectEnv={(env: DeploymentEnvKey) => setDeploymentEnv(env)}
          envVars={currentEnvVars}
          onChangeVar={updateEnvVar}
          onResetEnv={(env) => {
            resetEnvConfig(env);
            pushToast({
              title: `Reset ${env} demo environment variables`,
              description: 'Restored session variable defaults.',
              tone: 'info',
            });
          }}
          onValidate={handleValidateConfig}
          lastValidatedAt={lastConfigValidatedAt}
        />
      )}

      {/* Sections 6 & 9: Connection Diagnostics & Security Configuration Checklist */}
      <DiagnosticsAndChecklistSection
        integrations={hydratedIntegrations}
        testingId={testingId}
        runningAll={runningAllChecks}
        onRunAllChecks={handleRunAllChecks}
        onTestOne={handleTestOne}
        onInspectIntegration={(item) => setSelectedId(item.id)}
        checklist={securityChecklist}
      />

      {/* Section 7: Integration Detail Drawer */}
      <IntegrationDetailDrawer
        integration={selectedIntegration}
        testingId={testingId}
        onClose={() => setSelectedId(null)}
        onEdit={(item) => setEditingItem(item)}
        onTestConnection={handleTestOne}
        onToggleEnabled={handleToggleEnabled}
      />

      {/* Edit Configuration Modal */}
      <IntegrationConfigModal
        integration={editingItem}
        onClose={() => setEditingItem(null)}
        onSave={handleSaveModal}
      />
    </div>
  );
};
