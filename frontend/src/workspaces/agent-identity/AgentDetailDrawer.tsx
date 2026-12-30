import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  Edit3,
  KeyRound,
  Power,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Wrench,
} from 'lucide-react';
import type { AgentIdentity, AuditRecord, SecurityEvent } from '@/types/domain';
import type { BackendAgentToolGovernanceItem, BackendChallengeResponse } from '@/types/backend';
import { agentsApi } from '@/services/api/agentsApi';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { formatShortTime, formatUtcTimestamp, truncateHash } from '@/utils/hash';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import {
  AgentStatusBadge,
  DecisionBadge,
  IdentityStatusBadge,
  StatusBadge,
} from '@/components/badges/StatusBadge';

interface AgentDetailDrawerProps {
  agent: AgentIdentity | null;
  events: SecurityEvent[];
  auditRecords: AuditRecord[];
  onClose: () => void;
  onEdit: (agent: AgentIdentity) => void;
  onRequestStatusChange: (
    agent: AgentIdentity,
    targetStatus: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'REVOKED'
  ) => void;
  onRefreshRequested?: () => Promise<void>;
}

export const AgentDetailDrawer: React.FC<AgentDetailDrawerProps> = ({
  agent,
  events,
  auditRecords,
  onClose,
  onEdit,
  onRequestStatusChange,
  onRefreshRequested,
}) => {
  const { dataMode, canAdminister } = useAuth();
  const { pushToast } = useToast();

  const [toolGrants, setToolGrants] = useState<BackendAgentToolGovernanceItem[]>([]);
  const [toolsLoading, setToolsLoading] = useState(false);
  const [challengeData, setChallengeData] = useState<BackendChallengeResponse | null>(null);
  const [signatureInput, setSignatureInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [authzBusyId, setAuthzBusyId] = useState<string | null>(null);

  const loadAgentTools = useCallback(async () => {
    if (dataMode !== 'api' || !agent) {
      setToolGrants([]);
      return;
    }
    setToolsLoading(true);
    try {
      const items = await agentsApi.listAgentTools(agent.id);
      setToolGrants(items);
    } catch {
      setToolGrants([]);
    } finally {
      setToolsLoading(false);
    }
  }, [dataMode, agent]);

  useEffect(() => {
    setChallengeData(null);
    setSignatureInput('');
    void loadAgentTools();
  }, [loadAgentTools]);

  const agentEvents = agent ? events.filter((e) => e.agentId === agent.id).slice(0, 4) : [];
  const agentAudits = agent
    ? auditRecords.filter((a) => a.agentId === agent.id || a.agentName === agent.name).slice(0, 4)
    : [];

  const handleIssueChallenge = async () => {
    if (!agent) return;
    try {
      const ch = await agentsApi.issueChallenge(agent.id, 'VERIFY_IDENTITY');
      setChallengeData(ch);
      pushToast({
        title: 'Ed25519 Challenge Issued',
        description: `Challenge ${ch.challengeId} expires at ${formatShortTime(ch.expiresAt)}.`,
        tone: 'info',
      });
    } catch (err: unknown) {
      pushToast({
        title: 'Challenge Issuance Failed',
        description: err instanceof Error ? err.message : 'Unable to issue challenge.',
        tone: 'error',
      });
    }
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agent || !challengeData || !signatureInput.trim()) return;
    setVerifying(true);
    try {
      await agentsApi.verifyChallenge(agent.id, {
        challengeId: challengeData.challengeId,
        challenge: challengeData.challenge,
        signature: signatureInput.trim(),
      });
      setChallengeData(null);
      setSignatureInput('');
      pushToast({
        title: 'Cryptographic Identity Verified',
        description: `${agent.name} is now VERIFIED and ACTIVE.`,
        tone: 'success',
      });
      if (onRefreshRequested) await onRefreshRequested();
    } catch (err: unknown) {
      pushToast({
        title: 'Signature Verification Failed',
        description: err instanceof Error ? err.message : 'Invalid signature or expired challenge.',
        tone: 'error',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleAuthorizeTool = async (item: BackendAgentToolGovernanceItem) => {
    if (!agent) return;
    const scopes = item.requestedScope
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (scopes.length === 0) return;

    setAuthzBusyId(item.toolId);
    try {
      await agentsApi.authorizeAgentTool(agent.id, item.toolId, scopes);
      pushToast({
        title: 'Tool Authorized',
        description: `Granted ${item.toolName} (${scopes.join(', ')}) for ${agent.name}.`,
        tone: 'success',
      });
      await loadAgentTools();
      if (onRefreshRequested) await onRefreshRequested();
    } catch (err: unknown) {
      pushToast({
        title: 'Authorization Failed',
        description: err instanceof Error ? err.message : 'Unable to authorize tool.',
        tone: 'error',
      });
    } finally {
      setAuthzBusyId(null);
    }
  };

  const handleRevokeTool = async (item: BackendAgentToolGovernanceItem) => {
    if (!agent) return;
    setAuthzBusyId(item.toolId);
    try {
      await agentsApi.revokeAgentTool(agent.id, item.toolId, 'Revoked by operator in Identity Studio');
      pushToast({
        title: 'Tool Authorization Revoked',
        description: `Revoked ${item.toolName} grant for ${agent.name}.`,
        tone: 'warning',
      });
      await loadAgentTools();
      if (onRefreshRequested) await onRefreshRequested();
    } catch (err: unknown) {
      pushToast({
        title: 'Revocation Failed',
        description: err instanceof Error ? err.message : 'Unable to revoke tool authorization.',
        tone: 'error',
      });
    } finally {
      setAuthzBusyId(null);
    }
  };

  const isRevoked = agent?.status === 'REVOKED';

  return (
    <SlideDrawer
      open={agent !== null}
      onClose={onClose}
      title={agent ? agent.name : 'Agent Details'}
      subtitle={agent ? `${agent.id} · ${agent.slug}` : undefined}
      footer={
        agent &&
        (!isRevoked && (dataMode === 'demo' || canAdminister)) && (
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(agent)}>
              <Edit3 size={14} /> Edit
            </button>
            {agent.status !== 'ACTIVE' && agent.identityVerified && (
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={() => onRequestStatusChange(agent, 'ACTIVE')}
              >
                <Power size={14} /> Activate
              </button>
            )}
            {agent.status !== 'SUSPENDED' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onRequestStatusChange(agent, 'SUSPENDED')}
              >
                <Ban size={14} /> Suspend
              </button>
            )}
            {dataMode === 'api' && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => onRequestStatusChange(agent, 'REVOKED')}
              >
                <ShieldX size={14} /> Revoke
              </button>
            )}
          </>
        )
      }
    >
      {agent && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <AgentStatusBadge status={agent.status} />
            <IdentityStatusBadge status={agent.identityStatus} />
            <StatusBadge variant="info">Risk: {agent.riskTier}</StatusBadge>
            <StatusBadge variant={dataMode === 'api' ? 'cyan' : 'neutral'}>
              {dataMode === 'api' ? 'LIVE BACKEND RECORD' : 'SIMULATED RECORD'}
            </StatusBadge>
          </div>

          <div>
            <div className="form-label" style={{ marginBottom: 4 }}>
              Agent Overview
            </div>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>{agent.purpose}</p>
          </div>

          <div className="kv-grid">
            <div className="kv-item">
              <span className="kv-label">Agent ID</span>
              <span className="kv-value mono">{agent.id}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Owner &amp; Team</span>
              <span className="kv-value">
                {agent.owner} ({agent.department})
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Model Provider &amp; Name</span>
              <span className="kv-value mono">
                {agent.modelProvider} · {agent.modelName}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Endpoint</span>
              <span className="kv-value mono" style={{ fontSize: '0.78rem' }}>
                {agent.endpoint || 'Not configured'}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Registered</span>
              <span className="kv-value mono">{formatUtcTimestamp(agent.createdAt)}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Last Activity</span>
              <span className="kv-value mono">{formatUtcTimestamp(agent.lastSeenAt)}</span>
            </div>
          </div>

          <div>
            <div
              className="form-label"
              style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
            >
              <KeyRound size={14} /> Cryptographic Identity Verification
            </div>
            <div
              style={{
                padding: 11,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-surface-secondary)',
                border: '1px solid var(--border-default)',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.81rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Identity Type:</span>
                <span className="mono">{agent.verificationMethod}</span>
              </div>
              <pre className="code-block" style={{ padding: '7px 9px' }}>
                {agent.identityFingerprint}
              </pre>
              {dataMode === 'api' ? (
                <>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', display: 'flex', gap: 6 }}>
                    <ShieldCheck size={14} style={{ flexShrink: 0, color: 'var(--accent-primary)' }} />
                    <span>
                      Backed by Phase 2B Ed25519 challenge-response verification. Identity verification proves workload authenticity and never authorizes tools automatically.
                    </span>
                  </div>
                  {!agent.identityVerified && agent.status === 'PENDING_VERIFICATION' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleIssueChallenge()}
                      >
                        <KeyRound size={13} /> Issue Verification Challenge
                      </button>
                      {challengeData && (
                        <form
                          onSubmit={(e) => void handleSubmitVerification(e)}
                          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                        >
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                            Sign canonical challenge with agent Ed25519 private key (outside browser) and paste base64 signature:
                          </div>
                          <pre className="code-block" style={{ fontSize: '0.7rem', padding: 8 }}>
                            {challengeData.challenge}
                          </pre>
                          <input
                            className="input mono"
                            placeholder="Base64 Ed25519 signature..."
                            value={signatureInput}
                            onChange={(e) => setSignatureInput(e.target.value)}
                            required
                          />
                          <button type="submit" className="btn btn-primary btn-sm" disabled={verifying}>
                            {verifying ? 'Verifying Signature...' : 'Submit Signed Challenge'}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'flex', gap: 6 }}>
                  <ShieldAlert size={14} style={{ flexShrink: 0, color: 'var(--status-warning)' }} />
                  <span>
                    Simulated frontend identity state. Connect FastAPI backend for live Ed25519 verification.
                  </span>
                </div>
              )}
            </div>
          </div>

          <div>
            <div
              className="form-label"
              style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
            >
              <Wrench size={14} /> Assigned Tools &amp; Tool Authorizations
            </div>
            <div
              style={{
                padding: 12,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-surface-secondary)',
                border: '1px solid var(--border-default)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                {agent.permissionsSummary}
              </div>

              {dataMode === 'api' ? (
                toolsLoading ? (
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    Loading tool authorization grants...
                  </span>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {toolGrants.map((item) => {
                      const grantStatus = item.authorization?.authorizationStatus ?? 'UNGRANTED';
                      const isGranted = grantStatus === 'AUTHORIZED';
                      return (
                        <div
                          key={item.toolId}
                          style={{
                            padding: '8px 10px',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            flexWrap: 'wrap',
                          }}
                        >
                          <div>
                            <div className="mono" style={{ fontWeight: 600, fontSize: '0.8rem' }}>
                              {item.toolName}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                              Scope: <code className="mono">{item.requestedScope || 'none'}</code> · Grant:{' '}
                              <strong>{grantStatus}</strong>
                            </div>
                          </div>
                          {canAdminister && !isRevoked && agent.identityVerified && (
                            isGranted ? (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                disabled={authzBusyId === item.toolId}
                                onClick={() => void handleRevokeTool(item)}
                              >
                                Revoke Grant
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                disabled={authzBusyId === item.toolId || !item.requestedScope}
                                onClick={() => void handleAuthorizeTool(item)}
                              >
                                Authorize Tool
                              </button>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                <>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {agent.assignedTools.map((tool) => (
                      <span key={tool} className="badge badge-cyan">
                        <CheckCircle2 size={11} /> {tool}
                      </span>
                    ))}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {agent.requestedPermissions.map((perm) => (
                      <span key={perm} className="badge badge-neutral">
                        {perm}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <div>
            <div
              className="form-label"
              style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
            >
              <Activity size={14} /> Recent Activity
            </div>
            {agentEvents.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                No recent gateway events recorded for this agent.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {agentEvents.map((evt) => (
                  <div
                    key={evt.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.78rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <div>
                      <span className="mono" style={{ color: 'var(--accent-primary)' }}>
                        {evt.tool}
                      </span>{' '}
                      · {evt.eventType}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <DecisionBadge decision={evt.decision} />
                      <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        {formatShortTime(evt.timestamp)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div
              className="form-label"
              style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
            >
              <ScrollText size={14} /> Audit Event References
            </div>
            {agentAudits.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                No SHA-256 audit references linked to this agent yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {agentAudits.map((aud) => (
                  <div
                    key={aud.id}
                    style={{
                      padding: '7px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-inset)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.76rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span className="mono" style={{ color: 'var(--accent-secondary)' }}>
                      {aud.id} (#{aud.sequence})
                    </span>
                    <span className="mono" style={{ color: 'var(--text-muted)' }}>
                      {truncateHash(aud.currentHash, 10, 6)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </SlideDrawer>
  );
};
