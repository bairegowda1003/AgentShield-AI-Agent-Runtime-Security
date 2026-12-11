import React, { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  CheckCircle2,
  Edit3,
  FileCheck2,
  History,
  Play,
  Plus,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import type {
  DecisionType,
  PolicyEvaluationResult,
  PolicyEvaluationStep,
  SecurityPolicy,
} from '@/types/domain';
import { formatUtcTimestamp } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import { DecisionBadge } from '@/components/badges/StatusBadge';

const policySchema = z.object({
  name: z.string().min(4, 'Policy name must be at least 4 characters'),
  description: z.string().min(10, 'Provide a concise policy description'),
  priority: z.coerce.number().int().min(1).max(100),
  targetAgents: z.string().min(1, 'Specify target agents (e.g. * or slug)'),
  toolPattern: z.string().min(2, 'Specify pipe-separated tools or wildcard'),
  conditionExpression: z.string().min(4, 'Specify evaluation condition'),
  decision: z.enum(['ALLOW', 'BLOCK', 'REVIEW']),
  rationale: z.string().min(8, 'Provide security rationale'),
});

type PolicyFormValues = z.infer<typeof policySchema>;

export const PolicyStudioPage: React.FC = () => {
  const { agents, policies, policyHistory, addPolicy, updatePolicy, togglePolicyEnabled } =
    useAppState();
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState<'policies' | 'history'>('policies');
  const [search, setSearch] = useState('');
  const [decisionFilter, setDecisionFilter] = useState<'ALL' | DecisionType>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<SecurityPolicy | null>(null);

  const [testAgentId, setTestAgentId] = useState<string>(agents[0]?.id ?? '');
  const [testTool, setTestTool] = useState<string>('raw_sql_dump');
  const [testSensitivity, setTestSensitivity] = useState<'public' | 'confidential'>('public');
  const [testProtectedPath, setTestProtectedPath] = useState<boolean>(false);
  const [evalResult, setEvalResult] = useState<PolicyEvaluationResult | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PolicyFormValues>({
    resolver: zodResolver(policySchema),
  });

  const filteredPolicies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...policies]
      .sort((a, b) => a.priority - b.priority)
      .filter((p) => {
        if (decisionFilter !== 'ALL' && p.decision !== decisionFilter) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.toolPattern.toLowerCase().includes(q) ||
          p.targetAgents.toLowerCase().includes(q)
        );
      });
  }, [policies, search, decisionFilter]);

  const openCreatePolicy = () => {
    setEditingPolicy(null);
    reset({
      name: '',
      description: '',
      priority: 25,
      targetAgents: '*',
      toolPattern: 'web_search',
      conditionExpression: "agent.identityVerified == true && sensitivity == 'public'",
      decision: 'REVIEW',
      rationale: '',
    });
    setModalOpen(true);
  };

  const openEditPolicy = (policy: SecurityPolicy) => {
    setEditingPolicy(policy);
    reset({
      name: policy.name,
      description: policy.description,
      priority: policy.priority,
      targetAgents: policy.targetAgents,
      toolPattern: policy.toolPattern,
      conditionExpression: policy.conditionExpression,
      decision: policy.decision,
      rationale: policy.rationale,
    });
    setModalOpen(true);
  };

  const onSubmitPolicy = (values: PolicyFormValues) => {
    const now = new Date().toISOString();
    if (editingPolicy) {
      updatePolicy({
        ...editingPolicy,
        ...values,
        updatedAt: now,
      });
      pushToast({
        title: 'Policy updated',
        description: `${values.name} updated in Policy Enforcement Studio.`,
        tone: 'success',
      });
    } else {
      const created: SecurityPolicy = {
        id: `pol-${String(policies.length + 1).padStart(3, '0')}`,
        ...values,
        enabled: true,
        updatedAt: now,
        author: 'Baire Gowda',
        isDemo: true,
      };
      addPolicy(created);
      pushToast({
        title: 'Policy created',
        description: `${created.name} (${created.decision}) added at priority ${created.priority}.`,
        tone: 'success',
      });
    }
    setModalOpen(false);
  };

  const runEvaluationWith = (
    agentId: string,
    tool: string,
    sensitivity: 'public' | 'confidential',
    protectedPath: boolean
  ) => {
    const agent = agents.find((a) => a.id === agentId) ?? agents[0];
    if (!agent) return;

    const ordered = [...policies].filter((p) => p.enabled).sort((a, b) => a.priority - b.priority);
    const steps: PolicyEvaluationStep[] = [];
    let finalDecision: DecisionType = 'BLOCK';
    let matchedPolicyName: string | null = null;

    for (const pol of ordered) {
      const agentMatches =
        pol.targetAgents === '*' ||
        (pol.targetAgents === 'verified:*' && agent.identityVerified) ||
        pol.targetAgents.split('|').includes(agent.slug);

      const toolPatterns = pol.toolPattern.split('|').map((t) => t.trim());
      const toolMatches = toolPatterns.includes('*') || toolPatterns.includes(tool);

      let conditionMatches = true;
      let reason = 'Matched agent and tool scope.';

      if (pol.id === 'pol-001') {
        conditionMatches = agent.identityVerified && sensitivity === 'public';
        reason = conditionMatches
          ? 'Verified agent with public sensitivity parameter.'
          : 'Requires verified identity & public sensitivity.';
      } else if (pol.id === 'pol-002') {
        const isRestrictedDb = ['raw_sql_dump', 'sql_admin_exec', 'prod_db_write', 'sql_readonly_query'].includes(tool);
        conditionMatches = isRestrictedDb && !agent.assignedTools.includes(tool);
        reason = conditionMatches
          ? `Tool "${tool}" is outside agent's least-privilege tool list.`
          : 'Agent holds explicit tool binding or tool is not restricted DB.';
      } else if (pol.id === 'pol-003') {
        conditionMatches = sensitivity === 'confidential';
        reason = conditionMatches
          ? 'Confidential payload sensitivity triggered human egress review.'
          : 'Sensitivity is public; confidential review condition not triggered.';
      } else if (pol.id === 'pol-004') {
        conditionMatches = protectedPath || tool === 'write_protected_file' || tool === 'modify_iam_role';
        reason = conditionMatches
          ? 'Protected host/IAM resource targeted.'
          : 'Target resource is not flagged as protected.';
      } else if (pol.id === 'pol-005') {
        conditionMatches = agent.identityVerified;
      }

      const matched = agentMatches && toolMatches && conditionMatches;
      steps.push({
        policyId: pol.id,
        policyName: pol.name,
        priority: pol.priority,
        matched,
        decision: pol.decision,
        reason: !agentMatches
          ? 'Agent selector did not match.'
          : !toolMatches
            ? 'Tool pattern did not match.'
            : reason,
      });

      if (matched && matchedPolicyName === null) {
        matchedPolicyName = pol.name;
        finalDecision = pol.decision;
      }
    }

    if (!agent.identityVerified) {
      finalDecision = 'BLOCK';
      matchedPolicyName = 'GATEWAY-ID-002 (Fail-Closed Unverified Identity)';
    } else if (matchedPolicyName === null) {
      finalDecision = agent.assignedTools.includes(tool) ? 'ALLOW' : 'BLOCK';
      matchedPolicyName = agent.assignedTools.includes(tool)
        ? 'Default Assigned-Tool Allow'
        : 'Default Deny (No Explicit Rule Match)';
    }

    setEvalResult({
      finalDecision,
      matchedPolicyName,
      steps,
      evaluatedAt: new Date().toISOString(),
    });
  };

  const applyPreset = (
    agentId: string,
    tool: string,
    sensitivity: 'public' | 'confidential',
    protectedPath: boolean
  ) => {
    setTestAgentId(agentId);
    setTestTool(tool);
    setTestSensitivity(sensitivity);
    setTestProtectedPath(protectedPath);
    runEvaluationWith(agentId, tool, sensitivity, protectedPath);
  };

  return (
    <div>
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Policy Enforcement Studio</h1>
          <p className="workspace-subtitle">
            Inspect IF → THEN authorization rules and test how the AgentShield Policy Engine resolves requests.
          </p>
        </div>
        <div className="workspace-actions">
          <div className="tabs-bar">
            <button
              type="button"
              className={`tab-btn ${activeTab === 'policies' ? 'active' : ''}`}
              onClick={() => setActiveTab('policies')}
            >
              Active Policies ({policies.length})
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
              onClick={() => setActiveTab('history')}
            >
              <History size={13} style={{ marginRight: 4, verticalAlign: 'text-bottom' }} />
              History ({policyHistory.length})
            </button>
          </div>
          <button type="button" className="btn btn-primary" onClick={openCreatePolicy}>
            <Plus size={16} /> Create Policy
          </button>
        </div>
      </div>

      <DemoBanner message="Policy evaluation runs locally in-browser against demonstration rules to illustrate AgentShield's deterministic priority engine." />

      <div className="studio-split">
        {/* Left: Structured IF -> THEN Policy Rules */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <FileCheck2 size={17} style={{ color: 'var(--accent-primary)' }} />
                {activeTab === 'policies' ? 'Runtime Authorization Rules' : 'Policy Change History'}
              </div>
              <div className="card-subtitle">
                {activeTab === 'policies'
                  ? 'Evaluated in ascending priority order (lower number = higher precedence)'
                  : 'Session-tracked policy modifications'}
              </div>
            </div>
          </div>

          <div className="card-body">
            {activeTab === 'policies' ? (
              <>
                <div className="filter-bar">
                  <div className="search-input-wrap">
                    <Search size={15} className="search-input-icon" />
                    <input
                      type="text"
                      className="input"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter policies by name, tool, target..."
                      aria-label="Filter policies"
                    />
                  </div>
                  <select
                    className="select"
                    value={decisionFilter}
                    onChange={(e) => setDecisionFilter(e.target.value as 'ALL' | DecisionType)}
                    aria-label="Filter by decision"
                  >
                    <option value="ALL">All Decisions</option>
                    <option value="ALLOW">ALLOW</option>
                    <option value="BLOCK">BLOCK</option>
                    <option value="REVIEW">REVIEW</option>
                  </select>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {filteredPolicies.map((pol) => (
                    <div
                      key={pol.id}
                      style={{
                        padding: '14px 15px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--bg-surface-secondary)',
                        border: '1px solid var(--border-default)',
                        opacity: pol.enabled ? 1 : 0.6,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="badge badge-neutral">P{pol.priority}</span>
                          <DecisionBadge decision={pol.decision} />
                          <strong style={{ fontSize: '0.92rem' }}>{pol.name}</strong>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => openEditPolicy(pol)}
                            aria-label={`Edit ${pol.name}`}
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={pol.enabled}
                            aria-label={`Toggle ${pol.name}`}
                            className="switch-btn"
                            onClick={() => togglePolicyEnabled(pol.id)}
                          >
                            <span className="switch-thumb" />
                          </button>
                        </div>
                      </div>

                      <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {pol.description}
                      </p>

                      {/* Readable IF -> THEN Grammar */}
                      <div className="policy-grammar-row">
                        <div className="kv-item" style={{ background: 'var(--bg-inset)' }}>
                          <span className="kv-label">IF Agent</span>
                          <span className="kv-value mono" style={{ fontSize: '0.75rem', color: 'var(--accent-primary)' }}>
                            {pol.targetAgents}
                          </span>
                        </div>
                        <div className="kv-item" style={{ background: 'var(--bg-inset)' }}>
                          <span className="kv-label">AND Tool</span>
                          <span className="kv-value mono" style={{ fontSize: '0.75rem', color: 'var(--accent-secondary)' }}>
                            {pol.toolPattern}
                          </span>
                        </div>
                        <div className="kv-item" style={{ background: 'var(--bg-inset)' }}>
                          <span className="kv-label">THEN Verdict</span>
                          <div>
                            <DecisionBadge decision={pol.decision} />
                          </div>
                        </div>
                      </div>

                      <pre className="code-block" style={{ padding: '7px 10px', fontSize: '0.73rem' }}>
                        WHEN ({pol.conditionExpression})
                      </pre>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {policyHistory.map((h) => (
                  <div
                    key={h.id}
                    style={{
                      padding: '11px 13px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.86rem' }}>{h.policyName}</strong>
                      <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {formatUtcTimestamp(h.timestamp)}
                      </span>
                    </div>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                      {h.changeSummary}
                    </p>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 4 }}>
                      Author: {h.changedBy}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Improved Policy Evaluation Simulator */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <Sparkles size={16} style={{ color: 'var(--accent-secondary)' }} />
                Policy Evaluation Simulator
              </div>
              <div className="card-subtitle">
                Run a quick preset or customize parameters to trace rule evaluation
              </div>
            </div>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            <div>
              <div className="form-label" style={{ marginBottom: 6 }}>1-Click Example Scenarios</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => applyPreset('agt-05', 'web_search', 'public', false)}
                >
                  Permitted Search
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => applyPreset('agt-05', 'raw_sql_dump', 'public', false)}
                >
                  Unauthorized DB
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => applyPreset('agt-01', 'export_csv_report', 'confidential', false)}
                >
                  Confidential Export
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => applyPreset('agt-02', 'write_protected_file', 'public', true)}
                >
                  Protected File
                </button>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="eval-agent">Requesting Agent</label>
              <select
                id="eval-agent"
                className="select"
                style={{ width: '100%' }}
                value={testAgentId}
                onChange={(e) => setTestAgentId(e.target.value)}
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.identityVerified ? 'Verified' : 'Unverified'})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="eval-tool">Requested Tool</label>
              <select
                id="eval-tool"
                className="select"
                style={{ width: '100%' }}
                value={testTool}
                onChange={(e) => setTestTool(e.target.value)}
              >
                <option value="web_search">web_search (Permitted Search)</option>
                <option value="raw_sql_dump">raw_sql_dump (Unauthorized DB)</option>
                <option value="export_csv_report">export_csv_report (External Egress)</option>
                <option value="write_protected_file">write_protected_file (Protected Host File)</option>
                <option value="quarantine_session_request">quarantine_session_request (SOC Action)</option>
                <option value="sql_readonly_query">sql_readonly_query (Scoped DB Read)</option>
              </select>
            </div>

            <div className="form-row-2">
              <div className="form-field">
                <label className="form-label" htmlFor="eval-sens">Data Sensitivity</label>
                <select
                  id="eval-sens"
                  className="select"
                  style={{ width: '100%' }}
                  value={testSensitivity}
                  onChange={(e) => setTestSensitivity(e.target.value as 'public' | 'confidential')}
                >
                  <option value="public">public</option>
                  <option value="confidential">confidential</option>
                </select>
              </div>
              <div className="form-field" style={{ justifyContent: 'flex-end' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.84rem', minHeight: 38 }}>
                  <input
                    type="checkbox"
                    checked={testProtectedPath}
                    onChange={(e) => setTestProtectedPath(e.target.checked)}
                  />
                  Protected path (/etc/)
                </label>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => runEvaluationWith(testAgentId, testTool, testSensitivity, testProtectedPath)}
            >
              <Play size={15} /> Evaluate Request
            </button>

            {evalResult && (
              <div
                style={{
                  marginTop: 4,
                  padding: 13,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-inset)',
                  border: '1px solid var(--border-strong)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    FINAL DECISION
                  </span>
                  <DecisionBadge decision={evalResult.finalDecision} />
                </div>
                <div style={{ fontSize: '0.81rem' }}>
                  Matched:{' '}
                  <strong style={{ color: 'var(--accent-primary)' }}>{evalResult.matchedPolicyName}</strong>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {evalResult.steps.map((step) => (
                    <div
                      key={step.policyId}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 8,
                        padding: '7px 9px',
                        borderRadius: 'var(--radius-sm)',
                        background: step.matched ? 'var(--bg-surface-secondary)' : 'transparent',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '0.77rem',
                      }}
                    >
                      {step.matched ? (
                        <CheckCircle2 size={14} style={{ color: 'var(--accent-primary)', marginTop: 2, flexShrink: 0 }} />
                      ) : (
                        <XCircle size={14} style={{ color: 'var(--text-muted)', marginTop: 2, flexShrink: 0 }} />
                      )}
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600 }}>
                          P{step.priority} · {step.policyName}
                        </div>
                        <div style={{ color: 'var(--text-secondary)' }}>{step.reason}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Create / Edit Policy Modal */}
      {modalOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="modal-panel" style={{ width: 'min(620px, 100%)' }} role="dialog" aria-modal="true" aria-label={editingPolicy ? 'Edit Policy' : 'Create Policy'}>
            <div className="panel-header">
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                {editingPolicy ? `Edit ${editingPolicy.id}` : 'Create Authorization Policy'}
              </h2>
            </div>
            <form onSubmit={handleSubmit(onSubmitPolicy)} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div className="panel-body form-grid">
                <div className="form-row-3">
                  <div className="form-field">
                    <label className="form-label" htmlFor="pol-name">Policy Name</label>
                    <input id="pol-name" className="input" {...register('name')} />
                    {errors.name && <span className="form-error">{errors.name.message}</span>}
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="pol-prio">Priority</label>
                    <input id="pol-prio" type="number" className="input mono" {...register('priority')} />
                    {errors.priority && <span className="form-error">{errors.priority.message}</span>}
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="pol-dec">Decision</label>
                    <select id="pol-dec" className="select" style={{ width: '100%' }} {...register('decision')}>
                      <option value="ALLOW">ALLOW</option>
                      <option value="BLOCK">BLOCK</option>
                      <option value="REVIEW">REVIEW</option>
                    </select>
                  </div>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="pol-desc">Description</label>
                  <input id="pol-desc" className="input" {...register('description')} />
                  {errors.description && <span className="form-error">{errors.description.message}</span>}
                </div>

                <div className="form-row-2">
                  <div className="form-field">
                    <label className="form-label" htmlFor="pol-agents">Target Agents</label>
                    <input id="pol-agents" className="input mono" {...register('targetAgents')} />
                    {errors.targetAgents && <span className="form-error">{errors.targetAgents.message}</span>}
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="pol-tools">Tool Pattern</label>
                    <input id="pol-tools" className="input mono" {...register('toolPattern')} />
                    {errors.toolPattern && <span className="form-error">{errors.toolPattern.message}</span>}
                  </div>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="pol-cond">Condition Expression</label>
                  <input id="pol-cond" className="input mono" {...register('conditionExpression')} />
                  {errors.conditionExpression && <span className="form-error">{errors.conditionExpression.message}</span>}
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="pol-rat">Security Rationale</label>
                  <textarea id="pol-rat" className="textarea" {...register('rationale')} />
                  {errors.rationale && <span className="form-error">{errors.rationale.message}</span>}
                </div>
              </div>
              <div className="panel-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingPolicy ? 'Save Policy' : 'Create Policy'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
