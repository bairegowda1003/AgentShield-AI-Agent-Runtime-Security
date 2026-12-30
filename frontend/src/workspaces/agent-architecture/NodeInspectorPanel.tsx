import React from 'react';
import { Layers, Network, ShieldCheck } from 'lucide-react';
import type { AgentIdentity } from '@/types/domain';
import { StatusBadge } from '@/components/badges/StatusBadge';
import { ARCHITECTURE_NODE_DETAILS } from './architectureConstants';

interface NodeInspectorPanelProps {
  selectedNodeId: string;
  viewMode: 'control_plane' | 'agent_tools';
  agents: AgentIdentity[];
}

export const NodeInspectorPanel: React.FC<NodeInspectorPanelProps> = ({
  selectedNodeId,
  viewMode,
  agents,
}) => {
  const componentDetail =
    ARCHITECTURE_NODE_DETAILS.find((n) => n.id === selectedNodeId) ?? null;

  // Dynamic fallback when viewing Agent-to-Tool graph
  const dynamicAgent =
    viewMode === 'agent_tools' && selectedNodeId.startsWith('rel-')
      ? agents.find((a) => `rel-${a.id}` === selectedNodeId) ?? null
      : null;

  const dynamicTool =
    viewMode === 'agent_tools' && selectedNodeId.startsWith('tool-')
      ? selectedNodeId.replace('tool-', '')
      : null;

  const gatewayFallback =
    viewMode === 'agent_tools' && selectedNodeId === 'gw-hub'
      ? ARCHITECTURE_NODE_DETAILS.find((n) => n.id === 'gateway') ?? null
      : null;

  const resolved = componentDetail ?? gatewayFallback ?? ARCHITECTURE_NODE_DETAILS[3];

  return (
    <aside className="card arch-inspector-panel" aria-label="Architecture Node Inspector">
      <div className="card-header">
        <div className="card-title-wrap">
          <div className="card-title">
            <Network size={16} style={{ color: 'var(--accent-primary)' }} />
            Node Inspector
          </div>
          <div className="card-subtitle">Click any component node or step to inspect details</div>
        </div>
      </div>

      {dynamicAgent ? (
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: '1.02rem', overflowWrap: 'anywhere' }}>{dynamicAgent.name}</div>
            <div className="mono" style={{ fontSize: '0.77rem', color: 'var(--text-muted)', overflowWrap: 'anywhere' }}>
              {dynamicAgent.id} · {dynamicAgent.model}
            </div>
          </div>
          <div className="arch-inspector-badges">
            <StatusBadge variant="cyan">Agent Layer</StatusBadge>
            <StatusBadge variant={dynamicAgent.identityVerified ? 'success' : 'critical'}>
              {dynamicAgent.identityVerified ? 'VERIFIED (DEMO)' : 'UNVERIFIED'}
            </StatusBadge>
          </div>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', overflowWrap: 'anywhere' }}>{dynamicAgent.purpose}</p>
          <div>
            <div className="form-label" style={{ marginBottom: 6 }}>
              Bound Tools ({dynamicAgent.assignedTools.length})
            </div>
            <div className="arch-inspector-badges">
              {dynamicAgent.assignedTools.map((tool) => (
                <span key={tool} className="badge badge-neutral mono">
                  {tool}
                </span>
              ))}
            </div>
          </div>
        </div>
      ) : dynamicTool ? (
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ minWidth: 0 }}>
            <div className="mono" style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--accent-primary)', overflowWrap: 'anywhere' }}>
              {dynamicTool}
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Sandboxed External Tool Connector
            </div>
          </div>
          <div className="arch-inspector-badges">
            <StatusBadge variant="info">Tool &amp; Infrastructure Layer</StatusBadge>
          </div>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', overflowWrap: 'anywhere' }}>
            Downstream capability exposed strictly through AgentShield Gateway policy mediation.
          </p>
        </div>
      ) : (
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: '1.02rem', overflowWrap: 'anywhere' }}>{resolved.label}</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2, overflowWrap: 'anywhere' }}>
              {resolved.shortRole}
            </div>
          </div>

          <div className="arch-inspector-badges">
            <StatusBadge variant="cyan">
              <Layers size={11} style={{ flexShrink: 0 }} />
              <span>{resolved.layerLabel}</span>
            </StatusBadge>
            <StatusBadge variant={resolved.demoStatusVariant}>{resolved.demoStatus}</StatusBadge>
          </div>

          <div style={{ minWidth: 0 }}>
            <div className="form-label" style={{ marginBottom: 4 }}>
              Purpose
            </div>
            <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.5, overflowWrap: 'anywhere' }}>
              {resolved.purpose}
            </p>
          </div>

          <div style={{ minWidth: 0 }}>
            <div className="form-label" style={{ marginBottom: 5 }}>
              Responsibilities
            </div>
            <ul
              style={{
                paddingLeft: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                fontSize: '0.81rem',
                color: 'var(--text-primary)',
              }}
            >
              {resolved.responsibilities.map((item) => (
                <li key={item} style={{ overflowWrap: 'anywhere' }}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="kv-grid" style={{ gridTemplateColumns: '1fr' }}>
            <div className="kv-item">
              <span className="kv-label">Input</span>
              <span className="kv-value" style={{ fontSize: '0.8rem' }}>
                {resolved.input}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Output</span>
              <span className="kv-value" style={{ fontSize: '0.8rem' }}>
                {resolved.output}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Security Role</span>
              <span
                className="kv-value"
                style={{ fontSize: '0.8rem', display: 'flex', alignItems: 'flex-start', gap: 6 }}
              >
                <ShieldCheck size={14} style={{ color: 'var(--accent-primary)', flexShrink: 0, marginTop: 2 }} />
                <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{resolved.securityRole}</span>
              </span>
            </div>
          </div>

          <div style={{ minWidth: 0 }}>
            <div className="form-label" style={{ marginBottom: 6 }}>
              Related Technologies
            </div>
            <div className="arch-inspector-badges">
              {resolved.technologies.map((tech) => (
                <span key={tech} className="badge badge-neutral">
                  {tech}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
