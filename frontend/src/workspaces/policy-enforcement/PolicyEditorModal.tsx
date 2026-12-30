import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FileCheck2, X } from 'lucide-react';
import type { SecurityPolicy } from '@/types/domain';
import { useAuth } from '@/contexts/AuthContext';
import { COMMON_TOOL_PATTERNS, POLICY_CATEGORY_LABELS } from './policyConstants';

const policySchema = z.object({
  name: z.string().min(4, 'Policy name must be at least 4 characters'),
  description: z.string().min(10, 'Provide a concise policy description (min 10 chars)'),
  category: z.enum([
    'TOOL_ACCESS',
    'DATA_EGRESS',
    'HOST_PROTECTION',
    'INCIDENT_RESPONSE',
    'IDENTITY_GUARD',
  ]),
  priority: z.coerce.number().int().min(1, 'Priority min is 1').max(100, 'Priority max is 100'),
  targetAgents: z.string().min(1, 'Specify target agents (e.g. *, verified:*, or slug)'),
  toolPattern: z.string().min(1, 'Specify pipe-separated tool names or *'),
  conditionExpression: z.string().min(4, 'Provide a policy condition expression'),
  decision: z.enum(['ALLOW', 'BLOCK', 'REVIEW']),
  rationale: z.string().min(8, 'Provide security rationale (min 8 chars)'),
  enabled: z.boolean(),
  actionToken: z.enum(['READ', 'SEARCH', 'QUERY', 'EXPORT', 'SEND', 'WRITE', 'EXECUTE', 'DELETE']).default('READ'),
  resourcePath: z.string().min(1, 'Specify canonical resource path').default('docs/public/'),
  scopeToken: z.string().min(2, 'Specify permission scope').default('read:docs'),
});

export type PolicyFormValues = z.infer<typeof policySchema>;

interface PolicyEditorModalProps {
  open: boolean;
  editingPolicy: SecurityPolicy | null;
  onClose: () => void;
  onSave: (values: PolicyFormValues) => Promise<void> | void;
}

export const PolicyEditorModal: React.FC<PolicyEditorModalProps> = ({
  open,
  editingPolicy,
  onClose,
  onSave,
}) => {
  const { dataMode } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<PolicyFormValues>({
    resolver: zodResolver(policySchema),
    defaultValues: {
      name: '',
      description: '',
      category: 'TOOL_ACCESS',
      priority: 25,
      targetAgents: 'alpha-agent',
      toolPattern: 'doc_lookup',
      conditionExpression: 'READ on [docs/public/]',
      decision: 'ALLOW',
      rationale: '',
      enabled: true,
      actionToken: 'READ',
      resourcePath: 'docs/public/',
      scopeToken: 'read:docs',
    },
  });

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    if (editingPolicy) {
      reset({
        name: editingPolicy.name,
        description: editingPolicy.description,
        category: editingPolicy.category,
        priority: editingPolicy.priority,
        targetAgents: editingPolicy.targetAgents,
        toolPattern: editingPolicy.toolPattern,
        conditionExpression: editingPolicy.conditionExpression,
        decision: editingPolicy.decision,
        rationale: editingPolicy.rationale,
        enabled: editingPolicy.enabled,
        actionToken: 'READ',
        resourcePath: 'docs/public/',
        scopeToken: 'read:docs',
      });
    } else {
      reset({
        name: '',
        description: '',
        category: 'TOOL_ACCESS',
        priority: 25,
        targetAgents: 'alpha-agent',
        toolPattern: 'doc_lookup',
        conditionExpression: 'READ on [docs/public/]',
        decision: 'ALLOW',
        rationale: '',
        enabled: true,
        actionToken: 'READ',
        resourcePath: 'docs/public/',
        scopeToken: 'read:docs',
      });
    }
  }, [open, editingPolicy, reset]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const currentTools = watch('toolPattern') ?? '';
  const isEnabled = watch('enabled') ?? true;

  const toggleToolToken = (tool: string) => {
    const tokens = currentTools
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    const next = tokens.includes(tool)
      ? tokens.filter((t) => t !== tool)
      : [...tokens, tool];
    setValue('toolPattern', next.join('|'), { shouldValidate: true });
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
        style={{ width: 'min(660px, 100%)' }}
        role="dialog"
        aria-modal="true"
        aria-label={editingPolicy ? `Edit ${editingPolicy.id}` : 'Create Authorization Policy'}
      >
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <FileCheck2 size={18} style={{ color: 'var(--accent-primary)' }} />
            <div>
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                {editingPolicy ? `Edit ${editingPolicy.id} · ${editingPolicy.name}` : 'Create Authorization Policy'}
              </h2>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {dataMode === 'api'
                  ? 'Persists versioned deterministic rule definitions in FastAPI policy engine (wildcard * disallowed).'
                  : 'Validates and saves demonstration policy rules into session state.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="topbar-icon-btn"
            onClick={onClose}
            aria-label="Close policy editor"
          >
            <X size={16} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit(async (vals) => {
            setSubmitError(null);
            setSubmitting(true);
            try {
              await onSave(vals);
            } catch (err: unknown) {
              setSubmitError(err instanceof Error ? err.message : 'Unable to save security policy.');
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
                <label className="form-label" htmlFor="pol-name">Policy Name *</label>
                <input
                  id="pol-name"
                  className="input"
                  {...register('name')}
                  placeholder="e.g. Block External PII Webhook"
                />
                {errors.name && <span className="form-error">{errors.name.message}</span>}
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="pol-category">Category *</label>
                <select
                  id="pol-category"
                  className="select"
                  style={{ width: '100%' }}
                  {...register('category')}
                >
                  {Object.entries(POLICY_CATEGORY_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="pol-desc">Description *</label>
              <input
                id="pol-desc"
                className="input"
                {...register('description')}
                placeholder="Describe what this policy restricts or permits..."
              />
              {errors.description && <span className="form-error">{errors.description.message}</span>}
            </div>

            <div className="form-row-3">
              <div className="form-field">
                <label className="form-label" htmlFor="pol-prio">Priority (1–100) *</label>
                <input id="pol-prio" type="number" className="input mono" {...register('priority')} />
                {errors.priority && <span className="form-error">{errors.priority.message}</span>}
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="pol-dec">Decision *</label>
                <select
                  id="pol-dec"
                  className="select"
                  style={{ width: '100%' }}
                  {...register('decision')}
                >
                  <option value="ALLOW">ALLOW</option>
                  <option value="BLOCK">BLOCK</option>
                  <option value="REVIEW">REVIEW</option>
                </select>
              </div>

              <div className="form-field" style={{ justifyContent: 'flex-end' }}>
                <span className="form-label">Status</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 38 }}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isEnabled}
                    aria-label="Policy enabled status"
                    className="switch-btn"
                    onClick={() => setValue('enabled', !isEnabled)}
                  >
                    <span className="switch-thumb" />
                  </button>
                  <span style={{ fontSize: '0.82rem' }}>{isEnabled ? 'Enabled' : 'Disabled'}</span>
                </div>
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-field">
                <label className="form-label" htmlFor="pol-agents">Target Agents *</label>
                <input
                  id="pol-agents"
                  className="input mono"
                  {...register('targetAgents')}
                  placeholder="* or verified:* or agent-slug"
                />
                {errors.targetAgents && (
                  <span className="form-error">{errors.targetAgents.message}</span>
                )}
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="pol-tools">Target Tools *</label>
                <input
                  id="pol-tools"
                  className="input mono"
                  {...register('toolPattern')}
                  placeholder="tool_a|tool_b or *"
                />
                {errors.toolPattern && (
                  <span className="form-error">{errors.toolPattern.message}</span>
                )}
              </div>
            </div>

            <div className="form-field">
              <span className="form-label">Quick-Toggle Tool Targets</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {COMMON_TOOL_PATTERNS.map((tool) => {
                  const active = currentTools
                    .split('|')
                    .map((s) => s.trim())
                    .includes(tool);
                  return (
                    <button
                      key={tool}
                      type="button"
                      className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ minHeight: 28, fontSize: '0.72rem' }}
                      onClick={() => toggleToolToken(tool)}
                    >
                      {tool}
                    </button>
                  );
                })}
              </div>
            </div>

            {dataMode === 'api' && (
              <div className="form-row-3">
                <div className="form-field">
                  <label className="form-label" htmlFor="pol-action">Action *</label>
                  <select id="pol-action" className="select" style={{ width: '100%' }} {...register('actionToken')}>
                    {(['READ', 'SEARCH', 'QUERY', 'EXPORT', 'SEND', 'WRITE', 'EXECUTE', 'DELETE'] as const).map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="pol-resource">Canonical Resource *</label>
                  <input id="pol-resource" className="input mono" {...register('resourcePath')} placeholder="docs/public/" />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="pol-scope">Scope *</label>
                  <input id="pol-scope" className="input mono" {...register('scopeToken')} placeholder="read:docs" />
                </div>
              </div>
            )}

            <div className="form-field">
              <label className="form-label" htmlFor="pol-cond">Conditions Expression *</label>
              <input
                id="pol-cond"
                className="input mono"
                {...register('conditionExpression')}
                placeholder="agent.identityVerified == true && sensitivity == 'public'"
              />
              {errors.conditionExpression && (
                <span className="form-error">{errors.conditionExpression.message}</span>
              )}
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="pol-rat">Security Rationale *</label>
              <textarea
                id="pol-rat"
                className="textarea"
                {...register('rationale')}
                placeholder="Explain why this authorization decision is enforced..."
              />
              {errors.rationale && <span className="form-error">{errors.rationale.message}</span>}
            </div>
          </div>

          <div className="panel-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : editingPolicy ? 'Save Policy Changes' : 'Create Policy'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
