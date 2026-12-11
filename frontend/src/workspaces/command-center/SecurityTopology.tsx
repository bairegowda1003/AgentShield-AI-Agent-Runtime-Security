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
    title: 'User Request',
    shortRole: 'Prompt / Trigger',
    icon: User,
    description: 'External user prompt or automated workflow trigger initiates an agent task.',
    telemetryHint: 'Input boundary sanitized before agent reasoning',
  },
  {
    id: 'agent',
    title: 'AI Agent',
    shortRole: 'Identity + Reasoning',
    icon: Bot,
    description: 'Autonomous LLM agent proposes a tool call using its assigned cryptographic identity.',
    telemetryHint: '6 registered identities (5 active, 1 pending verification)',
  },
  {
    id: 'gateway',
    title: 'AgentShield Gateway',
    shortRole: 'Interception Proxy',
    icon: Shield,
    isGateway: true,
    description: 'Mandatory mediation layer intercepting every tool call before execution reaches external resources.',
    telemetryHint: 'Zero direct agent-to-tool bypass permitted',
  },
  {
    id: 'policy',
    title: 'Policy Engine',
    shortRole: 'Priority Rules',
    icon: Gavel,
    description: 'Evaluates priority-ordered ALLOW, BLOCK, and REVIEW policies against agent identity & tool scope.',
    telemetryHint: '5 deterministic rules active (avg ~14ms simulated)',
  },
  {
    id: 'threat',
    title: 'Threat Inspection',
    shortRole: 'PI & DLP Scan',
    icon: FileSearch,
    description: 'Inspects prompts and tool arguments for prompt injection, privilege escalation, and PII exposure.',
    telemetryHint: '6 threat categories monitored',
  },
  {
    id: 'decision',
    title: 'Authorization Decision',
    shortRole: 'Verdict Gate',
    icon: ShieldCheck,
    description: 'Combines policy match and threat score into a deterministic enforcement outcome.',
    telemetryHint: 'Fail-closed default on unverified identities',
  },
  {
    id: 'outcome',
    title: 'ALLOW / BLOCK / REVIEW',
    shortRole: 'Tri-State Branch',
    icon: Terminal,
    description: 'Routes safe calls onward, halts violations immediately, or pauses risky actions for human sign-off.',
    telemetryHint: 'Green = Allow · Red = Block · Amber = Human Review',
  },
  {
    id: 'execution',
    title: 'Controlled Tool Exec',
    shortRole: 'Sandboxed Target',
    icon: Wrench,
    description: 'Executes authorized tool invocation inside least-privilege connector boundaries.',
    telemetryHint: 'Only ALLOW or human-APPROVED actions reach tools',
  },
  {
    id: 'audit',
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

  const strokeColorFor = (index: number) => {
    if (trafficFilter === 'ALLOW') return 'var(--status-success)';
    if (trafficFilter === 'BLOCK') return 'var(--status-critical)';
    if (trafficFilter === 'REVIEW') return 'var(--status-warning)';
    if (index === 5 || index === 6) return 'var(--status-warning)';
    if (index >= 7) return 'var(--status-success)';
    return 'var(--accent-primary)';
  };

  return (
    <div className="card">
      <div className="card-header" style={{ flexWrap: 'wrap' }}>
        <div className="card-title-wrap">
          <div className="card-title">
            <Shield size={17} style={{ color: 'var(--accent-primary)' }} />
            AgentShield Security Topology
            <StatusBadge variant="cyan">9-Stage Runtime Flow</StatusBadge>
          </div>
          <div className="card-subtitle">
            Click any security stage to inspect its mediation role. Filter paths by enforcement decision.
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
            aria-label={animateFlow ? 'Pause flow particles' : 'Resume flow particles'}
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
                <React.Fragment key={stage.id}>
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

                  {idx < STAGES.length - 1 && (
                    <div className="topology-connector" aria-hidden="true">
                      <svg width="26" height="20" viewBox="0 0 26 20">
                        <line
                          x1="0"
                          y1="10"
                          x2="21"
                          y2="10"
                          stroke={strokeColorFor(idx)}
                          strokeWidth="2"
                          className={animateFlow ? 'flow-path-animated' : undefined}
                        />
                        <polygon points="19,6 26,10 19,14" fill={strokeColorFor(idx)} />
                      </svg>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        <div className="topology-detail-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <selectedStage.icon size={18} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{selectedStage.title}</div>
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
    </div>
  );
};
