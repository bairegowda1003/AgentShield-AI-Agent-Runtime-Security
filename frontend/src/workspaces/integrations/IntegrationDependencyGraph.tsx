import React, { useMemo } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { GitBranch } from 'lucide-react';
import type { IntegrationConfig, IntegrationConnectionStatus } from '@/types/domain';
import { IntegrationStatusBadge, StatusBadge } from '@/components/badges/StatusBadge';

interface DepNodeData extends Record<string, unknown> {
  label: string;
  role: string;
  status: IntegrationConnectionStatus;
  integrationId?: string;
}

const DepArchNode: React.FC<NodeProps<Node<DepNodeData>>> = ({ data }) => {
  return (
    <div
      className="arch-node-card"
      style={{ minWidth: 175, cursor: data.integrationId ? 'pointer' : 'default' }}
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
      <div style={{ fontWeight: 700, fontSize: '0.81rem' }}>{data.label}</div>
      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: 2 }}>
        {data.role}
      </div>
      <div style={{ marginTop: 6 }}>
        <IntegrationStatusBadge status={data.status} />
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

const nodeTypes = { depNode: DepArchNode };

interface IntegrationDependencyGraphProps {
  integrations: IntegrationConfig[];
  onSelectIntegration: (integration: IntegrationConfig) => void;
}

const DependencyGraphInner: React.FC<IntegrationDependencyGraphProps> = ({
  integrations,
  onSelectIntegration,
}) => {
  const byId = useMemo(() => new Map(integrations.map((i) => [i.id, i])), [integrations]);

  const statusOf = (id: string): IntegrationConnectionStatus =>
    byId.get(id)?.status ?? 'UNKNOWN';

  const nodes = useMemo<Node<DepNodeData>[]>(
    () => [
      {
        id: 'frontend',
        type: 'depNode',
        position: { x: 20, y: 120 },
        data: {
          label: 'Frontend Console',
          role: 'React + TypeScript UI',
          status: 'CONFIGURED_LOCAL',
        },
      },
      {
        id: 'fastapi',
        type: 'depNode',
        position: { x: 250, y: 120 },
        data: {
          label: 'FastAPI Backend',
          role: 'Control Plane API',
          status: statusOf('int-fastapi'),
          integrationId: 'int-fastapi',
        },
      },
      {
        id: 'gateway',
        type: 'depNode',
        position: { x: 485, y: 120 },
        data: {
          label: 'Security Gateway',
          role: 'Interception PEP',
          status: statusOf('int-gateway'),
          integrationId: 'int-gateway',
        },
      },
      {
        id: 'policy',
        type: 'depNode',
        position: { x: 720, y: 40 },
        data: {
          label: 'Policy Engine',
          role: 'ALLOW / BLOCK / REVIEW',
          status: statusOf('int-policy'),
          integrationId: 'int-policy',
        },
      },
      {
        id: 'langgraph',
        type: 'depNode',
        position: { x: 720, y: 195 },
        data: {
          label: 'Agent Runtime (LangGraph)',
          role: 'Orchestration Graph',
          status: statusOf('int-langgraph'),
          integrationId: 'int-langgraph',
        },
      },
      {
        id: 'ai-provider',
        type: 'depNode',
        position: { x: 965, y: 195 },
        data: {
          label: 'AI Provider (Ollama / Hosted)',
          role: 'LLM Inference',
          status: statusOf('int-ollama'),
          integrationId: 'int-ollama',
        },
      },
      {
        id: 'postgres',
        type: 'depNode',
        position: { x: 250, y: 315 },
        data: {
          label: 'PostgreSQL',
          role: 'Relational Ledger',
          status: statusOf('int-postgres'),
          integrationId: 'int-postgres',
        },
      },
      {
        id: 'audit',
        type: 'depNode',
        position: { x: 485, y: 315 },
        data: {
          label: 'Audit Integrity Service',
          role: 'SHA-256 Hash Chain',
          status: statusOf('int-audit'),
          integrationId: 'int-audit',
        },
      },
      {
        id: 'otel',
        type: 'depNode',
        position: { x: 720, y: 315 },
        data: {
          label: 'OpenTelemetry',
          role: 'Traces / Logs / Metrics',
          status: statusOf('int-otel'),
          integrationId: 'int-otel',
        },
      },
      {
        id: 'prom-grafana',
        type: 'depNode',
        position: { x: 965, y: 315 },
        data: {
          label: 'Prometheus / Grafana',
          role: 'SOC Dashboards (Planned)',
          status: statusOf('int-otel'),
          integrationId: 'int-otel',
        },
      },
    ],
    [byId]
  );

  const edges = useMemo<Edge[]>(() => {
    const defs = [
      { id: 'd-fe-api', source: 'frontend', target: 'fastapi', label: 'REST / JSON', sH: 'right', tH: 'left', color: '#32d9ca' },
      { id: 'd-api-gw', source: 'fastapi', target: 'gateway', label: 'Tool Mediation', sH: 'right', tH: 'left', color: '#32d9ca' },
      { id: 'd-gw-pol', source: 'gateway', target: 'policy', label: 'Policy Eval', sH: 'right', tH: 'left', color: '#35d39a' },
      { id: 'd-pol-lg', source: 'policy', target: 'langgraph', label: 'Authorized Dispatch', sH: 'bottom', tH: 'top', color: '#35d39a' },
      { id: 'd-lg-ai', source: 'langgraph', target: 'ai-provider', label: 'Inference Prompt', sH: 'right', tH: 'left', color: '#5b9bff' },
      { id: 'd-api-pg', source: 'fastapi', target: 'postgres', label: 'SQLAlchemy Pool', sH: 'bottom', tH: 'top', color: '#f5b84b' },
      { id: 'd-gw-aud', source: 'gateway', target: 'audit', label: 'SHA-256 Event', sH: 'bottom', tH: 'top', color: '#8b7cff' },
      { id: 'd-aud-pg', source: 'audit', target: 'postgres', label: 'Persist Ledger', sH: 'left', tH: 'right', color: '#8b7cff' },
      { id: 'd-gw-otel', source: 'gateway', target: 'otel', label: 'OTLP Spans', sH: 'bottom', tH: 'top', color: '#5b9bff' },
      { id: 'd-otel-pg', source: 'otel', target: 'prom-grafana', label: 'Scrape / Dashboards', sH: 'right', tH: 'left', color: '#5b9bff' },
    ];

    return defs.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sH,
      targetHandle: e.tH,
      label: e.label,
      animated: true,
      style: { stroke: e.color, strokeWidth: 2 },
      labelStyle: { fill: 'var(--text-secondary)', fontSize: 10.5 },
      labelBgStyle: { fill: 'var(--bg-surface)', fillOpacity: 0.9 },
      markerEnd: { type: MarkerType.ArrowClosed, color: e.color },
    }));
  }, []);

  return (
    <section className="card" aria-label="Integration Dependency Architecture" style={{ marginBottom: 18 }}>
      <div className="card-header">
        <div className="card-title-wrap">
          <div className="card-title">
            <GitBranch size={17} style={{ color: 'var(--accent-primary)' }} />
            Integration Dependency &amp; Infrastructure Map
          </div>
          <div className="card-subtitle">
            Click any service node to open its configuration, health history, and security notes in the Detail Drawer
          </div>
        </div>
        <StatusBadge variant="info">REACT FLOW TOPOLOGY</StatusBadge>
      </div>

      <div className="card-body">
        <div className="reactflow-wrapper" style={{ height: 'clamp(340px, 50vh, 460px)' }}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodeClick={(_e, node) => {
              const data = node.data as DepNodeData;
              if (data.integrationId) {
                const match = byId.get(data.integrationId);
                if (match) onSelectIntegration(match);
              }
            }}
            fitView
            fitViewOptions={{ padding: 0.14 }}
            minZoom={0.35}
            maxZoom={1.7}
            attributionPosition="bottom-left"
          >
            <Background color="var(--border-default)" gap={20} />
            <Controls showInteractive={false} />
            <MiniMap
              pannable
              zoomable
              nodeColor="var(--bg-surface-secondary)"
              maskColor="rgba(9, 12, 18, 0.62)"
            />
          </ReactFlow>
        </div>
      </div>
    </section>
  );
};

export const IntegrationDependencyGraph: React.FC<IntegrationDependencyGraphProps> = (props) => {
  return (
    <ReactFlowProvider>
      <DependencyGraphInner {...props} />
    </ReactFlowProvider>
  );
};
