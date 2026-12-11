import React from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import {
  Activity,
  Bot,
  Database,
  FileSearch,
  LockKeyhole,
  Scale,
  Shield,
  ShieldAlert,
  UserCheck,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { ArchitectureLayerKey, EdgePathKind } from './architectureConstants';

export interface SecurityArchNodeData extends Record<string, unknown> {
  label: string;
  role: string;
  layerLabel: string;
  layerKey?: ArchitectureLayerKey;
  isGateway?: boolean;
  simState?: 'idle' | 'active' | 'visited' | 'blocked' | 'review';
  dimmed?: boolean;
  stepBadge?: string;
}

export interface LayerGroupNodeData extends Record<string, unknown> {
  label: string;
  subtitle: string;
  highlighted?: boolean;
}

const NODE_ICON_MAP: Record<string, LucideIcon> = {
  user: Users,
  'ai-agent': Bot,
  'identity-verifier': LockKeyhole,
  gateway: Shield,
  'policy-engine': Scale,
  'threat-detector': ShieldAlert,
  'approval-manager': UserCheck,
  'external-tools': Wrench,
  'audit-engine': FileSearch,
  database: Database,
  observability: Activity,
};

export const PATH_KIND_COLOR: Record<EdgePathKind, string> = {
  ALLOW: '#35d39a',
  BLOCK: '#ff647c',
  REVIEW: '#f5b84b',
  PROCESSING: '#32d9ca',
};

export const SecurityArchNode: React.FC<NodeProps<Node<SecurityArchNodeData>>> = ({
  id,
  data,
  selected,
}) => {
  const Icon = NODE_ICON_MAP[id] ?? Shield;
  const simClass =
    data.simState && data.simState !== 'idle' ? `sim-${data.simState}` : '';

  return (
    <div
      className={`arch-node-card ${data.isGateway ? 'gateway' : ''} ${
        selected ? 'selected' : ''
      } ${simClass}`}
      style={{
        opacity: data.dimmed ? 0.34 : 1,
        transition: 'opacity 180ms ease, border-color 180ms ease, box-shadow 180ms ease',
      }}
    >
      <Handle
        id="left"
        type="target"
        position={Position.Left}
        style={{ background: 'var(--accent-primary)', width: 7, height: 7 }}
      />
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        style={{ background: 'var(--accent-primary)', width: 7, height: 7 }}
      />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontWeight: 700,
            fontSize: '0.8rem',
            lineHeight: 1.25,
          }}
        >
          <Icon
            size={14}
            style={{
              color: data.isGateway ? 'var(--accent-primary)' : 'var(--text-secondary)',
              flexShrink: 0,
            }}
          />
          {data.label}
        </span>
        {data.stepBadge && (
          <span
            className="mono"
            style={{
              fontSize: '0.65rem',
              padding: '1px 6px',
              borderRadius: 999,
              background: 'var(--accent-primary-dim)',
              color: 'var(--accent-primary)',
              border: '1px solid var(--accent-primary-border)',
              flexShrink: 0,
            }}
          >
            {data.stepBadge}
          </span>
        )}
      </div>

      <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)', marginTop: 3 }}>
        {data.role}
      </div>

      <div
        className="mono"
        style={{ fontSize: '0.64rem', color: 'var(--accent-secondary)', marginTop: 4 }}
      >
        {data.layerLabel}
      </div>

      <Handle
        id="right"
        type="source"
        position={Position.Right}
        style={{ background: 'var(--accent-primary)', width: 7, height: 7 }}
      />
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        style={{ background: 'var(--accent-primary)', width: 7, height: 7 }}
      />
    </div>
  );
};

export const LayerBandNode: React.FC<NodeProps<Node<LayerGroupNodeData>>> = ({ data }) => {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        borderRadius: 12,
        border: `1px dashed ${
          data.highlighted ? 'var(--accent-primary)' : 'var(--border-strong)'
        }`,
        background: data.highlighted
          ? 'rgba(50, 217, 202, 0.05)'
          : 'rgba(19, 25, 36, 0.35)',
        padding: '10px 12px',
        pointerEvents: 'none',
      }}
    >
      <div
        className="mono"
        style={{
          fontSize: '0.69rem',
          fontWeight: 700,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          color: data.highlighted ? 'var(--accent-primary)' : 'var(--text-secondary)',
        }}
      >
        {data.label}
      </div>
      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 1 }}>
        {data.subtitle}
      </div>
    </div>
  );
};
