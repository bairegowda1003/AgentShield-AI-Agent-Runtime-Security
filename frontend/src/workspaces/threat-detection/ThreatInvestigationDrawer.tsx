import React from 'react';
import {
  Bot,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  RotateCcw,
  SearchCode,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  AgentIdentity,
  AuditRecord,
  SecurityEvent,
  SecurityPolicy,
  ThreatDetection,
} from '@/types/domain';
import { formatShortTime, formatUtcTimestamp } from '@/utils/hash';
import { SlideDrawer } from '@/components/drawers/SlideDrawer';
import {
  AgentStatusBadge,
  DecisionBadge,
  IdentityStatusBadge,
  SeverityBadge,
  StatusBadge,
  ThreatStatusBadge,
} from '@/components/badges/StatusBadge';
import { THREAT_CATEGORY_LABELS } from './threatConstants';

interface ThreatInvestigationDrawerProps {
  threat: ThreatDetection | null;
  agents: AgentIdentity[];
  policies: SecurityPolicy[];
  auditRecords: AuditRecord[];
  events: SecurityEvent[];
  onClose: () => void;
  onMarkInvestigating: (threat: ThreatDetection) => void;
  onRequestResolve: (threat: ThreatDetection) => void;
  onRequestReopen: (threat: ThreatDetection) => void;
}

export const ThreatInvestigationDrawer: React.FC<ThreatInvestigationDrawerProps> = ({
  threat,
  agents,
  policies,
  auditRecords,
  events,
  onClose,
  onMarkInvestigating,
  onRequestResolve,
  onRequestReopen,
}) => {
  const associatedAgent = threat
    ? agents.find((a) => a.id === threat.agentId) ?? null
    : null;
  const relatedPolicy = threat
    ? policies.find((p) => p.id === threat.relatedPolicyId) ?? null
    : null;

  const matchedAudits = threat
    ? auditRecords.filter(
        (rec) =>
          threat.relatedAuditIds.includes(rec.id) ||
          (rec.agentName === threat.agentName && rec.tool === threat.requestedTool)
      )
    : [];

  const matchedEvents = threat
    ? events.filter(
        (evt) =>
          threat.relatedAuditIds.includes(evt.id) ||
          (evt.agentId === threat.agentId && evt.tool === threat.requestedTool)
      )
    : [];

  const isClosed =
    threat?.status === 'RESOLVED' ||
    threat?.status === 'CONTAINED' ||
    threat?.status === 'DISMISSED';

  return (
    <SlideDrawer
      open={threat !== null}
      onClose={onClose}
      title={threat ? threat.title : 'Threat Investigation'}
      subtitle={
        threat
          ? `${threat.id} · ${THREAT_CATEGORY_LABELS[threat.category]} · ${threat.detectionSource}`
          : undefined
      }
      footer={
        threat && (
          <>
            {threat.status !== 'INVESTIGATING' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onMarkInvestigating(threat)}
              >
                <SearchCode size={14} /> Mark Investigating
              </button>
            )}
            {threat.status !== 'RESOLVED' && (
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={() => onRequestResolve(threat)}
              >
                <CheckCircle2 size={14} /> Resolve
              </button>
            )}
            {isClosed && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onRequestReopen(threat)}
              >
                <RotateCcw size={14} /> Reopen
              </button>
            )}
          </>
        )
      }
    >
      {threat && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Status & Overview */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <SeverityBadge severity={threat.severity} />
            <ThreatStatusBadge status={threat.status} />
            <StatusBadge variant="cyan">{THREAT_CATEGORY_LABELS[threat.category]}</StatusBadge>
            <StatusBadge variant="info">DEMO RECORD</StatusBadge>
          </div>

          <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>{threat.summary}</p>

          {/* Core Detection Metadata */}
          <div className="kv-grid">
            <div className="kv-item">
              <span className="kv-label">Threat ID</span>
              <span className="kv-value mono">{threat.id}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Detection Timestamp</span>
              <span className="kv-value mono">{formatUtcTimestamp(threat.timestamp)}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Detection Source</span>
              <span className="kv-value">{threat.detectionSource}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Confidence Score (Demo)</span>
              <span className="kv-value mono">{Math.round(threat.confidenceScore * 100)}%</span>
            </div>
          </div>

          {/* Associated Agent Identity */}
          <div
            style={{
              padding: 12,
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-surface-secondary)',
              border: '1px solid var(--border-default)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: '0.84rem' }}>
                <Bot size={15} style={{ color: 'var(--accent-primary)' }} />
                Associated Agent Identity
              </span>
              <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {threat.agentId}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 600, fontSize: '0.86rem' }}>{threat.agentName}</span>
              {associatedAgent && (
                <>
                  <IdentityStatusBadge status={associatedAgent.identityStatus} />
                  <AgentStatusBadge status={associatedAgent.status} />
                </>
              )}
            </div>
            {associatedAgent && (
              <div className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
                {associatedAgent.identityFingerprint}
              </div>
            )}
          </div>

          {/* Requested Tool & Action */}
          <div>
            <div className="form-label" style={{ marginBottom: 6 }}>
              Requested Tool & Action
            </div>
            <div className="kv-grid">
              <div className="kv-item">
                <span className="kv-label">Requested Tool</span>
                <span className="kv-value mono" style={{ color: 'var(--accent-primary)' }}>
                  {threat.requestedTool}
                </span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Affected Resource</span>
                <span className="kv-value mono" style={{ wordBreak: 'break-word' }}>
                  {threat.affectedResource}
                </span>
              </div>
            </div>
            <div
              className="mono"
              style={{
                marginTop: 8,
                padding: '9px 11px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-inset)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.78rem',
              }}
            >
              {threat.requestedAction}
            </div>
          </div>

          {/* Matched Rule & Related Policy */}
          <div className="kv-grid">
            <div className="kv-item">
              <span className="kv-label">Matched Security Rule</span>
              <span className="kv-value mono" style={{ color: 'var(--accent-primary)', fontSize: '0.77rem' }}>
                {threat.detectionRule}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Related Policy</span>
              <span className="kv-value" style={{ fontSize: '0.8rem' }}>
                <span className="mono" style={{ color: 'var(--accent-primary)' }}>
                  {threat.relatedPolicyId}
                </span>{' '}
                · {relatedPolicy?.name ?? threat.relatedPolicyName}
                {relatedPolicy && (
                  <span style={{ marginLeft: 6 }}>
                    <DecisionBadge decision={relatedPolicy.decision} />
                  </span>
                )}
              </span>
            </div>
          </div>

          {/* Evidence & Indicators */}
          <div>
            <div className="form-label" style={{ marginBottom: 6 }}>
              Indicators Observed
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              {threat.indicators.map((ind) => (
                <span key={ind} className="badge badge-warning">
                  {ind}
                </span>
              ))}
            </div>

            <div className="form-label" style={{ marginBottom: 5 }}>
              Captured Payload Evidence (Simulated)
            </div>
            <pre className="code-block">{threat.evidencePayload}</pre>
          </div>

          {/* Recommended Investigation Steps */}
          <div>
            <div
              className="form-label"
              style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <ClipboardCheck size={14} style={{ color: 'var(--accent-primary)' }} />
              Recommended Investigation Steps
            </div>
            <ol
              style={{
                paddingLeft: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                fontSize: '0.83rem',
                color: 'var(--text-primary)',
                marginBottom: 10,
              }}
            >
              {threat.investigationSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <div
              style={{
                padding: 11,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-surface-secondary)',
                border: '1px solid var(--border-default)',
                fontSize: '0.82rem',
                color: 'var(--text-secondary)',
              }}
            >
              <strong style={{ color: 'var(--text-primary)' }}>Containment guidance:</strong>{' '}
              {threat.recommendedResponse}
            </div>
          </div>

          {/* Triage Session Note */}
          {threat.triageNote && (
            <div
              style={{
                padding: 11,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-inset)',
                border: '1px solid var(--border-default)',
                fontSize: '0.81rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <ShieldCheck size={13} style={{ color: 'var(--status-success)' }} />
                  Session Triage Note
                </span>
                {threat.triagedAt && (
                  <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {formatShortTime(threat.triagedAt)}
                  </span>
                )}
              </div>
              <p style={{ color: 'var(--text-secondary)' }}>{threat.triageNote}</p>
            </div>
          )}

          {/* Related Audit & Event References */}
          <div>
            <div
              className="form-label"
              style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <FileText size={14} style={{ color: 'var(--accent-primary)' }} />
              Related Audit & Event References ({matchedAudits.length + matchedEvents.length})
            </div>
            {matchedAudits.length === 0 && matchedEvents.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Reference IDs: {threat.relatedAuditIds.join(', ') || 'None recorded'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {matchedAudits.map((aud) => (
                  <div
                    key={aud.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-primary)' }}>
                        Audit #{aud.sequence} · {aud.id}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {aud.action}
                      </div>
                    </div>
                    <DecisionBadge decision={aud.decision} />
                  </div>
                ))}
                {matchedEvents.map((evt) => (
                  <div
                    key={evt.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-primary)' }}>
                        Event {evt.id} · {formatShortTime(evt.timestamp)}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {evt.summary}
                      </div>
                    </div>
                    <DecisionBadge decision={evt.decision} />
                  </div>
                ))}
              </div>
            )}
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
            Session triage actions update local demonstration state across Command Center and Threat Detection Studio.
          </div>
        </div>
      )}
    </SlideDrawer>
  );
};
