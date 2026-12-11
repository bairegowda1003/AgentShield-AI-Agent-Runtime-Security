import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Bot, X } from 'lucide-react';
import type { AgentIdentity } from '@/types/domain';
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

interface AgentRegistrationModalProps {
  open: boolean;
  editingAgent: AgentIdentity | null;
  onClose: () => void;
  onSave: (values: AgentRegistrationValues) => void;
}

export const AgentRegistrationModal: React.FC<AgentRegistrationModalProps> = ({
  open,
  editingAgent,
  onClose,
  onSave,
}) => {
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
      modelName: 'llama3.2:latest',
      verificationMethod: 'ED25519_KEY',
      endpoint: '',
      assignedTools: ['web_search'],
      requestedPermissions: ['search:public_web'],
      permissionsSummary: '',
      riskTier: 'MODERATE',
    },
  });

  useEffect(() => {
    if (!open) return;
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
        modelName: 'llama3.2:latest',
        verificationMethod: 'ED25519_KEY',
        endpoint: '',
        assignedTools: ['web_search'],
        requestedPermissions: ['search:public_web'],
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
                {editingAgent
                  ? 'Update agent metadata in simulated session registry.'
                  : 'Creates a demonstration entry with PENDING identity status (no live cryptographic keys issued).'}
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
          onSubmit={handleSubmit(onSave)}
          style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}
        >
          <div className="panel-body form-grid">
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
                placeholder="e.g. Read-only KB search; external writes require approval"
              />
              {errors.permissionsSummary && (
                <span className="form-error">{errors.permissionsSummary.message}</span>
              )}
            </div>
          </div>

          <div className="panel-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              {editingAgent ? 'Save Changes' : 'Create Demo Agent'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
