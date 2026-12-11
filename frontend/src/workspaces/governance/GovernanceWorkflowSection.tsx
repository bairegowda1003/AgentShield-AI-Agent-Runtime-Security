import React, { useState } from 'react';
import { ArrowRight, Clock, Info, Scale, ShieldAlert } from 'lucide-react';
import type { ApprovalRequest } from '@/types/domain';
import { ApprovalStatusBadge, SeverityBadge, StatusBadge } from '@/components/badges/StatusBadge';
import { GOVERNANCE_SAFEGUARDS, HITL_GOVERNANCE_STAGES } from './governanceConstants';

interface GovernanceWorkflowSectionProps {
  highlightedRequest: ApprovalRequest | null;
}

export const GovernanceWorkflowSection: React.FC<GovernanceWorkflowSectionProps> = ({
  highlightedRequest,
}) => {
  const [selectedStage, setSelectedStage] = useState<number>(5);
  const stageMeta =
    HITL_GOVERNANCE_STAGES.find((s) => s.step === selectedStage) ?? HITL_GOVERNANCE_STAGES[4];

  return (
    <section className="card" aria-label="Human-in-the-Loop Governance Workflow" style={{ marginBottom: 16 }}>
      <div className="card-header">
        <div className="card-title-wrap">
          <div className="card-title">
            <Scale size={16} style={{ color: 'var(--accent-primary)' }} />
            Human-in-the-Loop Governance Pipeline
          </div>
          <div className="card-subtitle">
            How AgentShield pauses high-risk actions prior to tool dispatch (frontend workflow demonstration)
          </div>
        </div>
        <StatusBadge variant="info">FAIL-CLOSED DESIGN</StatusBadge>
      </div>

      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="gov-workflow-grid" role="group" aria-label="Governance pipeline stages">
          {HITL_GOVERNANCE_STAGES.map((stage, idx) => (
            <div key={stage.step} className="gov-stage-wrap">
              <button
                type="button"
                className={`topology-node-btn ${selectedStage === stage.step ? 'selected' : ''} ${
                  stage.step === 5 ? 'gateway' : ''
                }`}
                onClick={() => setSelectedStage(stage.step)}
              >
                <span className="topology-step-num">0{stage.step}</span>
                <span style={{ fontWeight: 700, fontSize: '0.78rem', lineHeight: 1.25 }}>
                  {stage.title}
                </span>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                  {stage.actor}
                </span>
              </button>
              {idx < HITL_GOVERNANCE_STAGES.length - 1 && (
                <ArrowRight size={13} className="gov-stage-arrow" aria-hidden="true" />
              )}
            </div>
          ))}
        </div>

        <div className="topology-detail-bar" style={{ marginTop: 0 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>
              Stage 0{stageMeta.step} · {stageMeta.title} ({stageMeta.actor})
            </div>
            <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)', marginTop: 2 }}>
              {stageMeta.summary}
            </div>
          </div>
          <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            UI simulation does not dispatch external tools
          </span>
        </div>

        {/* Three Safeguard Cards */}
        <div className="gov-safeguard-grid">
          {GOVERNANCE_SAFEGUARDS.map((item, idx) => (
            <div
              key={item.title}
              style={{
                padding: 12,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-surface-secondary)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: '0.82rem' }}>
                {idx === 0 ? (
                  <ShieldAlert size={14} style={{ color: 'var(--status-warning)' }} />
                ) : idx === 1 ? (
                  <Info size={14} style={{ color: 'var(--accent-primary)' }} />
                ) : (
                  <Clock size={14} style={{ color: 'var(--status-critical)' }} />
                )}
                {item.title}
              </div>
              <p style={{ fontSize: '0.77rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                {item.detail}
              </p>
            </div>
          ))}
        </div>

        {/* Highlighted Request Decision Trace */}
        {highlightedRequest && (
          <div
            style={{
              padding: '11px 14px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-inset)',
              border: '1px solid var(--border-default)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)', fontSize: '0.79rem' }}>
                  Decision Trace · {highlightedRequest.id}
                </span>
                <SeverityBadge severity={highlightedRequest.riskLevel} />
                <ApprovalStatusBadge status={highlightedRequest.status} />
              </div>
              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                {highlightedRequest.expirySummary}
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
              {highlightedRequest.decisionTrace.map((step, i) => (
                <span key={step} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span className="badge badge-neutral mono">#{i + 1}</span>
                  {step}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
