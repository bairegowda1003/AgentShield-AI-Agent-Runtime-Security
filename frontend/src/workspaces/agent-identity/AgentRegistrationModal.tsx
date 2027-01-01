import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Bot, Download, KeyRound, ShieldAlert, Trash2, X } from 'lucide-react';
import type { AgentIdentity } from '@/types/domain';
import { useAppState } from '@/contexts/AppStateContext';
import { useAuth } from '@/contexts/AuthContext';
import {
  canUseLocalTestKeyTools,
  generateLocalTestEd25519Keypair,
  removeLocalTestKey,
  saveLocalTestKey,
  type RetainedLocalTestKey,
} from '@/utils/ed25519TestKeys';
import {
  AVAILABLE_PERMISSIONS,
  AVAILABLE_TOOLS,
  IDENTITY_TYPES,
  MODEL_PROVIDERS,
} from './agentConstants';

const agentFormSchema = z.object({
  name: z.string().min(3, 'Agent name must be at least 3 characters'),
  slug: z
    .string()
    .min(3, 'Slug must be at least 3 characters')
    .regex(/^[a-z0-9-]+$/, 'Use lowercase letters, numbers, and hyphens only'),
  purpose: z.string().min(10, 'Provide a clear description (min 10 characters)'),
  owner: z.string().min(2, 'Owner name is required'),
  department: z.string().min(2, 'Team or department is required'),
  modelProvider: z.string().min(2, 'Select a model provider'),
  modelName: z.string().min(2, 'Model name is required'),
  verificationMethod: z.enum(['SPIFFE_X509', 'ED25519_KEY', 'SIGNED_JWT']),
  publicKeyPem: z.string().optional().default(''),
  endpoint: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || /^https?:\/\/.+/.test(val),
      'Endpoint must start with http:// or https://'
    ),
  assignedTools: z.array(z.string()).min(1, 'Assign at least one tool'),
  requestedPermissions: z.array(z.string()).min(1, 'Select at least one permission scope'),
  permissionsSummary: z.string().min(8, 'Summarize requested permissions (min 8 characters)'),
  riskTier: z.enum(['LOW', 'MODERATE', 'HIGH', 'CRITICAL']),
});

export type AgentRegistrationValues = z.infer<typeof agentFormSchema>;

function triggerPemDownload(filename: string, contents: string): void {
  const blob = new Blob([contents], { type: 'application/x-pem-file' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

interface AgentRegistrationModalProps {
  open: boolean;
  editingAgent: AgentIdentity | null;
  onClose: () => void;
  onSave: (values: AgentRegistrationValues) => Promise<void> | void;
}

export const AgentRegistrationModal: React.FC<AgentRegistrationModalProps> = ({
  open,
  editingAgent,
  onClose,
  onSave,
}) => {
  const { dataMode } = useAuth();
  const { systemHealth } = useAppState();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [generatedTestKey, setGeneratedTestKey] = useState<RetainedLocalTestKey | null>(null);
  const allowDevTestKeys = canUseLocalTestKeyTools(systemHealth?.environment);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<AgentRegistrationValues>({
    resolver: zodResolver(agentFormSchema),
    defaultValues: {
      name: '',
      slug: '',
      purpose: '',
      owner: '',
      department: '',
      modelProvider: 'Ollama',
      modelName: 'llama3.2:1b',
      verificationMethod: 'ED25519_KEY',
      publicKeyPem: '',
      endpoint: '',
      assignedTools: ['doc_lookup'],
      requestedPermissions: ['read:docs'],
      permissionsSummary: '',
      riskTier: 'MODERATE',
    },
  });

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    setGeneratedTestKey(null);
    if (editingAgent) {
      reset({
        name: editingAgent.name,
        slug: editingAgent.slug,
        purpose: editingAgent.purpose,
        owner: editingAgent.owner,
        department: editingAgent.department,
        modelProvider: editingAgent.modelProvider,
        modelName: editingAgent.modelName,
        verificationMethod: editingAgent.verificationMethod,
        publicKeyPem: '',
        endpoint: editingAgent.endpoint ?? '',
        assignedTools: editingAgent.assignedTools,
        requestedPermissions: editingAgent.requestedPermissions,
        permissionsSummary: editingAgent.permissionsSummary,
        riskTier: editingAgent.riskTier,
      });
    } else {
      reset({
        name: '',
        slug: '',
        purpose: '',
        owner: '',
        department: '',
        modelProvider: 'Ollama',
        modelName: 'llama3.2:1b',
        verificationMethod: 'ED25519_KEY',
        publicKeyPem: '',
        endpoint: '',
        assignedTools: ['doc_lookup'],
        requestedPermissions: ['read:docs'],
        permissionsSummary: '',
        riskTier: 'MODERATE',
      });
    }
  }, [open, editingAgent, reset]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const selectedTools = watch('assignedTools') ?? [];
  const selectedPermissions = watch('requestedPermissions') ?? [];

  const toggleItem = (
    field: 'assignedTools' | 'requestedPermissions',
    current: string[],
    item: string
  ) => {
    const next = current.includes(item) ? current.filter((v) => v !== item) : [...current, item];
    setValue(field, next, { shouldValidate: true });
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
        style={{ width: 'min(680px, 100%)' }}
        role="dialog"
        aria-modal="true"
        aria-label={editingAgent ? `Edit ${editingAgent.name}` : 'Register New Agent'}
      >
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Bot size={18} style={{ color: 'var(--accent-primary)' }} />
            <div>
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                {editingAgent ? `Edit ${editingAgent.name}` : 'Register New Agent'}
              </h2>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {dataMode === 'api'
                  ? editingAgent
                    ? 'Update agent metadata via PATCH /api/v1/agents/{id}.'
                    : 'Registers a new agent in PENDING_VERIFICATION using an Ed25519 SPKI public key (private keys are never stored).'
                  : editingAgent
                    ? 'Update agent metadata in simulated session registry.'
                    : 'Creates a demonstration entry with PENDING identity status.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="topbar-icon-btn"
            onClick={onClose}
            aria-label="Close registration modal"
          >
            <X size={16} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit(async (vals) => {
            setSubmitError(null);
            if (dataMode === 'api' && !editingAgent && !(vals.publicKeyPem || '').trim()) {
              setSubmitError('An Ed25519 SPKI public key PEM is required for backend agent registration.');
              return;
            }
            setSubmitting(true);
            try {
              await onSave(vals);
            } catch (err: unknown) {
              setSubmitError(err instanceof Error ? err.message : 'Unable to save agent registration.');
            } finally {
              setSubmitting(false);
            }
          })}
          style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}
        >
          <div className="panel-body form-grid">
            {submitError && (
              <div
                role="alert"
                style={{
                  padding: '9px 11px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--status-critical-bg)',
                  border: '1px solid var(--status-critical-border)',
                  fontSize: '0.79rem',
                }}
              >
                {submitError}
              </div>
            )}
            <div className="form-row-2">
              <div className="form-field">
                <label className="form-label" htmlFor="reg-agent-name">Agent Name *</label>
                <input
                  id="reg-agent-name"
                  className="input"
                  {...register('name')}
                  placeholder="e.g. Procurement Auditor"
                />
                {errors.name && <span className="form-error">{errors.name.message}</span>}
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="reg-agent-slug">Identifier Slug *</label>
                <input
                  id="reg-agent-slug"
                  className="input mono"
                  {...register('slug')}
                  placeholder="e.g. procurement-auditor"
                />
                {errors.slug && <span className="form-error">{errors.slug.message}</span>}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="reg-agent-desc">Description *</label>
              <textarea
                id="reg-agent-desc"
                className="textarea"
                {...register('purpose')}
                placeholder="Describe agent responsibilities and intended boundaries..."
              />
              {errors.purpose && <span className="form-error">{errors.purpose.message}</span>}
            </div>

            <div className="form-row-2">
              <div className="form-field">
                <label className="form-label" htmlFor="reg-agent-owner">Owner *</label>
                <input
                  id="reg-agent-owner"
                  className="input"
                  {...register('owner')}
                  placeholder="e.g. Ananya Rao"
                />
                {errors.owner && <span className="form-error">{errors.owner.message}</span>}
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="reg-agent-dept">Team / Department *</label>
                <input
                  id="reg-agent-dept"
                  className="input"
                  {...register('department')}
                  placeholder="e.g. Compliance Ops"
                />
                {errors.department && <span className="form-error">{errors.department.message}</span>}
              </div>
            </div>

            <div className="form-row-3">
              <div className="form-field">
                <label className="form-label" htmlFor="reg-provider">Model Provider *</label>
                <select
                  id="reg-provider"
                  className="select"
                  style={{ width: '100%' }}
                  {...register('modelProvider')}
                >
                  {MODEL_PROVIDERS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                {errors.modelProvider && (
                  <span className="form-error">{errors.modelProvider.message}</span>
                )}
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="reg-model-name">Model Name *</label>
                <input
                  id="reg-model-name"
                  className="input mono"
                  {...register('modelName')}
                  placeholder="e.g. llama3.2:latest"
                />
                {errors.modelName && <span className="form-error">{errors.modelName.message}</span>}
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="reg-risk">Risk Classification *</label>
                <select
                  id="reg-risk"
                  className="select"
                  style={{ width: '100%' }}
                  {...register('riskTier')}
                >
                  <option value="LOW">LOW</option>
                  <option value="MODERATE">MODERATE</option>
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-field">
                <label className="form-label" htmlFor="reg-id-type">Identity Type *</label>
                <select
                  id="reg-id-type"
                  className="select"
                  style={{ width: '100%' }}
                  {...register('verificationMethod')}
                >
                  {IDENTITY_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="reg-endpoint">Agent Endpoint (Optional)</label>
                <input
                  id="reg-endpoint"
                  className="input mono"
                  {...register('endpoint')}
                  placeholder="http://127.0.0.1:11434/agents/..."
                />
                {errors.endpoint && <span className="form-error">{errors.endpoint.message}</span>}
              </div>
            </div>

            <div className="form-field">
              <span className="form-label">Assigned Tools *</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {AVAILABLE_TOOLS.map((tool) => {
                  const active = selectedTools.includes(tool);
                  return (
                    <button
                      key={tool}
                      type="button"
                      onClick={() => toggleItem('assignedTools', selectedTools, tool)}
                      className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ minHeight: 30, fontSize: '0.73rem' }}
                    >
                      {tool}
                    </button>
                  );
                })}
              </div>
              {errors.assignedTools && (
                <span className="form-error">{errors.assignedTools.message}</span>
              )}
            </div>

            <div className="form-field">
              <span className="form-label">Requested Permissions *</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {AVAILABLE_PERMISSIONS.map((perm) => {
                  const active = selectedPermissions.includes(perm);
                  return (
                    <button
                      key={perm}
                      type="button"
                      onClick={() => toggleItem('requestedPermissions', selectedPermissions, perm)}
                      className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ minHeight: 30, fontSize: '0.73rem' }}
                    >
                      {perm}
                    </button>
                  );
                })}
              </div>
              {errors.requestedPermissions && (
                <span className="form-error">{errors.requestedPermissions.message}</span>
              )}
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="reg-perm-summary">Permission Summary *</label>
              <input
                id="reg-perm-summary"
                className="input"
                {...register('permissionsSummary')}
                placeholder="e.g. Read-only docs search; reports and alerts policy-gated"
              />
              {errors.permissionsSummary && (
                <span className="form-error">{errors.permissionsSummary.message}</span>
              )}
            </div>

            {dataMode === 'api' && !editingAgent && (
              <div className="form-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8, flexWrap: 'wrap' }}>
                  <label className="form-label" htmlFor="reg-pubkey-pem">
                    Ed25519 Public Key (SPKI PEM) *
                  </label>
                  {allowDevTestKeys && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        void generateLocalTestEd25519Keypair()
                          .then((pair) => {
                            const slugVal = watch('slug')?.trim();
                            const nameVal = watch('name')?.trim();
                            const retained: RetainedLocalTestKey = {
                              fingerprint: pair.fingerprint,
                              publicKeyPem: pair.publicKeyPem,
                              privateKeyPem: pair.privateKeyPem,
                              label: nameVal || slugVal || 'Local Test Agent',
                              createdAt: new Date().toISOString(),
                            };
                            saveLocalTestKey(retained);
                            setGeneratedTestKey(retained);
                            setValue('publicKeyPem', pair.publicKeyPem, { shouldValidate: true });
                            setSubmitError(null);
                          })
                          .catch((err: unknown) => {
                            setSubmitError(
                              err instanceof Error
                                ? err.message
                                : 'Browser WebCrypto Ed25519 unavailable; paste SPKI PEM generated offline.'
                            );
                          });
                      }}
                    >
                      <KeyRound size={13} /> Generate Test Keypair (Dev Only)
                    </button>
                  )}
                </div>
                <textarea
                  id="reg-pubkey-pem"
                  className="textarea mono"
                  rows={4}
                  {...register('publicKeyPem')}
                  placeholder={'-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----'}
                />
                {generatedTestKey && (
                  <div
                    style={{
                      marginTop: 6,
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface-secondary)',
                      border: '1px solid var(--accent-primary-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--accent-primary)' }}>
                        DEV TEST KEY RETAINED LOCALLY
                      </span>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ minHeight: 28, fontSize: '0.72rem' }}
                          onClick={() => {
                            const safeName = (watch('slug') || 'agent').replace(/[^a-z0-9-_]/gi, '-');
                            triggerPemDownload(
                              `${safeName}-test-private.pem`,
                              generatedTestKey.privateKeyPem
                            );
                          }}
                        >
                          <Download size={12} /> Export Test Private Key (.pem)
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ minHeight: 28, fontSize: '0.72rem', color: 'var(--status-critical)' }}
                          onClick={() => {
                            removeLocalTestKey(generatedTestKey.fingerprint);
                            setGeneratedTestKey(null);
                          }}
                        >
                          <Trash2 size={12} /> Discard
                        </button>
                      </div>
                    </div>
                    <div className="mono" style={{ fontSize: '0.71rem', color: 'var(--text-secondary)', overflowWrap: 'anywhere' }}>
                      Fingerprint: {generatedTestKey.fingerprint}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                      <ShieldAlert size={13} style={{ flexShrink: 0, marginTop: 1, color: 'var(--status-warning)' }} />
                      <span>
                        Private key is retained strictly in this browser session for signing your verification challenge and is never transmitted to or stored on the backend.
                      </span>
                    </div>
                  </div>
                )}
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  Only the SPKI public key is transmitted and persisted on the server. Private keys never leave your client.
                </span>
              </div>
            )}
          </div>

          <div className="panel-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting
                ? 'Saving...'
                : editingAgent
                  ? 'Save Changes'
                  : dataMode === 'api'
                    ? 'Register Agent'
                    : 'Create Demo Agent'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
