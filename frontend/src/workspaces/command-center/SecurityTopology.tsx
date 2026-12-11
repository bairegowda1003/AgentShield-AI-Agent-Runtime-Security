import React, { useState } from 'react';
import {
  Bot,
  FileSearch,
  Gavel,
  Pause,
  Play,
  ScrollText,
  Shield,
  ShieldCheck,
  Terminal,
  User,
  Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { StatusBadge } from '@/components/badges/StatusBadge';

type TrafficFilter = 'ALL' | 'ALLOW' | 'BLOCK' | 'REVIEW';

interface TopologyStage {
  id: string;
  step: string;
  title: string;
  shortRole: string;
  icon: LucideIcon;
  isGateway?: boolean;
  description: string;
  telemetryHint: string;
}

const STAGES: TopologyStage[] = [
  {
    id: 'user',
    step: '01',
    title: 'User Request',
    shortRole: 'Prompt / Trigger',
    icon: User,
    description: 'External user prompt or automated workflow trigger initiates an agent task.',
    telemetryHint: 'Input boundary sanitized before reasoning',
  },
  {
    id: 'agent',
    step: '02',
    title: 'AI Agent',
    shortRole: 'Identity + Reasoning',
    icon: Bot,
    description: 'Autonomous LLM agent proposes a tool call using its assigned cryptographic identity.',
    telemetryHint: 'SPIFFE / Ed25519 / JWT credential attached',
  },
  {
    id: 'gateway',
    step: '03',
    title: 'AgentShield Gateway',
    shortRole: 'Interception Proxy',
    icon: Shield,
    isGateway: true,
    description: 'Mandatory mediation layer intercepting every tool call before execution reaches external resources.',
    telemetryHint: 'Zero direct agent-to-tool bypass permitted',
  },
  {
    id: 'policy',
    step: '04',
    title: 'Policy Engine',
    shortRole: 'Priority Rules',
    icon: Gavel,
    description: 'Evaluates priority-ordered ALLOW, BLOCK, and REVIEW policies against agent identity & tool scope.',
    telemetryHint: 'Deterministic rule precedence (P5 -> P20)',
  },
  {
    id: 'threat',
    step: '05',
    title: 'Threat Inspection',
    shortRole: 'PI & DLP Scan',
    icon: FileSearch,
    description: 'Inspects prompts and tool arguments for prompt injection, privilege escalation, and PII exposure.',
    telemetryHint: '6 threat categories monitored',
  },
  {
    id: 'decision',
    step: '06',
    title: 'Authorization Decision',
    shortRole: 'Verdict Gate',
    icon: ShieldCheck,
    description: 'Combines policy match and threat score into a deterministic enforcement outcome.',
    telemetryHint: 'Fail-closed default on unverified identities',
  },
  {
    id: 'outcome',
    step: '07',
    title: 'ALLOW / BLOCK / REVIEW',
    shortRole: 'Tri-State Branch',
    icon: Terminal,
    description: 'Routes safe calls onward, halts violations immediately, or pauses risky actions for human sign-off.',
    telemetryHint: 'Green = Allow · Red = Block · Amber = Human Review',
  },
  {
    id: 'execution',
    step: '08',
    title: 'Controlled Tool Exec',
    shortRole: 'Sandboxed Target',
    icon: Wrench,
    description: 'Executes authorized tool invocation inside least-privilege connector boundaries.',
    telemetryHint: 'Only ALLOW or human-APPROVED calls reach tools',
  },
  {
    id: 'audit',
    step: '09',
    title: 'Audit Logging',
    shortRole: 'SHA-256 Chain',
    icon: ScrollText,
    description: 'Appends tamper-evident hash-linked record capturing agent, tool, decision, and timestamp.',
    telemetryHint: 'Cryptographic chain verifiable in Governance Center',
  },
];

export const SecurityTopology: React.FC<{ activeAssessmentStage?: number | null }> = ({
  activeAssessmentStage = null,
}) => {
  const [selectedId, setSelectedId] = useState<string>('gateway');
  const [trafficFilter, setTrafficFilter] = useState<TrafficFilter>('ALL');
  const [animateFlow, setAnimateFlow] = useState(true);

  const selectedStage = STAGES.find((s) => s.id === selectedId) ?? STAGES[2];

  const flowColor =
    trafficFilter === 'ALLOW'
      ? 'var(--status-success)'
      : trafficFilter === 'BLOCK'
        ? 'var(--status-critical)'
        : trafficFilter === 'REVIEW'
          ? 'var(--status-warning)'
          : 'var(--accent-primary)';

  return (
    <section className="card" aria-label="AgentShield Runtime Security Topology">
      <div className="card-header">
        <div className="card-title-wrap">
          <div className="card-title">
            <Shield size={18} style={{ color: 'var(--accent-primary)' }} />
            Runtime Security Mediation Topology
            <StatusBadge variant="cyan">9-Stage Control Plane</StatusBadge>
          </div>
          <div className="card-subtitle">
            Primary runtime interception journey from agent request to SHA-256 audit logging. Select any stage to inspect controls.
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <div className="tabs-bar" role="group" aria-label="Filter topology traffic path">
            {(['ALL', 'ALLOW', 'BLOCK', 'REVIEW'] as TrafficFilter[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`tab-btn ${trafficFilter === mode ? 'active' : ''}`}
                onClick={() => setTrafficFilter(mode)}
              >
                {mode === 'ALL' ? 'All Paths' : mode}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setAnimateFlow((v) => !v)}
            aria-label={animateFlow ? 'Pause flow animation' : 'Resume flow animation'}
          >
            {animateFlow ? <Pause size={13} /> : <Play size={13} />}
            {animateFlow ? 'Pause Flow' : 'Resume Flow'}
          </button>
        </div>
      </div>

      <div className="card-body">
        <div className="topology-surface">
          <div className="topology-pipeline">
            {STAGES.map((stage, idx) => {
              const Icon = stage.icon;
              const isSelected = stage.id === selectedId;
              const isAssessmentHighlighted = activeAssessmentStage === idx;
              return (
                <div key={stage.id} className="topology-node-wrap">
                  <button
                    type="button"
                    onClick={() => setSelectedId(stage.id)}
                    className={`topology-node-btn ${stage.isGateway ? 'gateway gateway-beacon' : ''} ${
                      isSelected ? 'selected' : ''
                    }`}
                    style={
                      isAssessmentHighlighted
                        ? {
                            borderColor: 'var(--accent-primary)',
                            boxShadow: '0 0 0 2px var(--accent-primary-dim)',
                          }
                        : undefined
                    }
                  >
                    <span className="topology-step-num">{stage.step}</span>
                    <span
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 'var(--radius-sm)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: stage.isGateway
                          ? 'var(--accent-primary-dim)'
                          : 'var(--bg-surface-secondary)',
                        color: stage.isGateway ? 'var(--accent-primary)' : 'var(--accent-secondary)',
                      }}
                    >
                      <Icon size={16} />
                    </span>
                    <span style={{ fontSize: '0.78rem', fontWeight: 600, lineHeight: 1.2 }}>
                      {stage.title}
                    </span>
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                      {stage.shortRole}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="topology-flow-bar" aria-hidden="true">
            <div
              className={animateFlow ? 'topology-flow-pulse' : undefined}
              style={{
                background: `linear-gradient(90deg, transparent, ${flowColor}, transparent)`,
                width: animateFlow ? '45%' : '100%',
                opacity: animateFlow ? 0.9 : 0.35,
              }}
            />
          </div>
        </div>

        <div className="topology-detail-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <selectedStage.icon size={18} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                Stage {selectedStage.step}: {selectedStage.title}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                {selectedStage.description}
              </div>
            </div>
          </div>
          <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--accent-primary)' }}>
            {selectedStage.telemetryHint}
          </span>
        </div>
      </div>
    </section>
  );
};
