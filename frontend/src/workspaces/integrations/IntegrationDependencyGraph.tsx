import React, { useEffect, useMemo } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { GitBranch, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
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
      style={{
        width: 192,
        minWidth: 192,
        cursor: data.integrationId ? 'pointer' : 'default',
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
      <div style={{ fontWeight: 700, fontSize: '0.8rem', lineHeight: 1.25 }}>{data.label}</div>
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
  const { theme } = useTheme();
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const byId = useMemo(() => new Map(integrations.map((i) => [i.id, i])), [integrations]);

  const statusOf = (id: string): IntegrationConnectionStatus =>
    byId.get(id)?.status ?? 'UNKNOWN';

  const nodes = useMemo<Node<DepNodeData>[]>(
    () => [
      {
        id: 'frontend',
        type: 'depNode',
        position: { x: 20, y: 24 },
        data: {
          label: 'Frontend Console',
          role: 'Implemented React + TS UI',
          status: 'CONFIGURED_LOCAL',
        },
      },
      {
        id: 'fastapi',
        type: 'depNode',
        position: { x: 255, y: 24 },
        data: {
          label: 'FastAPI Backend',
          role: 'Planned Control Plane API',
          status: statusOf('int-fastapi'),
          integrationId: 'int-fastapi',
        },
      },
      {
        id: 'gateway',
        type: 'depNode',
        position: { x: 490, y: 24 },
        data: {
          label: 'Security Gateway',
          role: 'Demo Interception PEP',
          status: statusOf('int-gateway'),
          integrationId: 'int-gateway',
        },
      },
      {
        id: 'policy',
        type: 'depNode',
        position: { x: 725, y: 24 },
        data: {
          label: 'Policy Engine',
          role: 'Demo Rule Evaluator',
          status: statusOf('int-policy'),
          integrationId: 'int-policy',
        },
      },
      {
        id: 'langgraph',
        type: 'depNode',
        position: { x: 960, y: 24 },
        data: {
          label: 'Agent Runtime (LangGraph)',
          role: 'Planned Orchestration',
          status: statusOf('int-langgraph'),
          integrationId: 'int-langgraph',
        },
      },
      {
        id: 'audit',
        type: 'depNode',
        position: { x: 490, y: 170 },
        data: {
          label: 'Audit Integrity Service',
          role: 'Browser SHA-256 Chain',
          status: statusOf('int-audit'),
          integrationId: 'int-audit',
        },
      },
      {
        id: 'otel',
        type: 'depNode',
        position: { x: 725, y: 170 },
        data: {
          label: 'OpenTelemetry',
          role: 'Planned Traces & Metrics',
          status: statusOf('int-otel'),
          integrationId: 'int-otel',
        },
      },
      {
        id: 'ai-provider',
        type: 'depNode',
        position: { x: 960, y: 170 },
        data: {
          label: 'AI Provider (Ollama / Hosted)',
          role: 'Planned LLM Inference',
          status: statusOf('int-ollama'),
          integrationId: 'int-ollama',
        },
      },
      {
        id: 'postgres',
        type: 'depNode',
        position: { x: 255, y: 310 },
        data: {
          label: 'PostgreSQL',
          role: 'Planned Relational DB',
          status: statusOf('int-postgres'),
          integrationId: 'int-postgres',
        },
      },
      {
        id: 'prom-grafana',
        type: 'depNode',
        position: { x: 725, y: 310 },
        data: {
          label: 'Prometheus / Grafana',
          role: 'Planned SOC Dashboards',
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
      { id: 'd-api-gw', source: 'fastapi', target: 'gateway', label: 'Tool Call', sH: 'right', tH: 'left', color: '#32d9ca' },
      { id: 'd-gw-pol', source: 'gateway', target: 'policy', label: 'Policy Eval', sH: 'right', tH: 'left', color: '#35d39a' },
      { id: 'd-pol-lg', source: 'policy', target: 'langgraph', label: 'Authorized', sH: 'right', tH: 'left', color: '#35d39a' },
      { id: 'd-lg-ai', source: 'langgraph', target: 'ai-provider', label: 'LLM Inference', sH: 'bottom', tH: 'top', color: '#5b9bff' },
      { id: 'd-api-pg', source: 'fastapi', target: 'postgres', label: 'SQLAlchemy Pool', sH: 'bottom', tH: 'top', color: '#f5b84b' },
      { id: 'd-gw-aud', source: 'gateway', target: 'audit', label: 'SHA-256 Event', sH: 'bottom', tH: 'top', color: '#8b7cff' },
      { id: 'd-aud-pg', source: 'audit', target: 'postgres', label: 'Persist Ledger', sH: 'bottom', tH: 'left', color: '#8b7cff' },
      { id: 'd-pol-otel', source: 'policy', target: 'otel', label: 'OTLP Spans', sH: 'bottom', tH: 'top', color: '#5b9bff' },
      { id: 'd-otel-pg', source: 'otel', target: 'prom-grafana', label: 'Scrape / Dashboards', sH: 'bottom', tH: 'top', color: '#5b9bff' },
    ];

    return defs.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sH,
      targetHandle: e.tH,
      type: 'smoothstep',
      label: e.label,
      animated: true,
      style: { stroke: e.color, strokeWidth: 2 },
      labelStyle: { fill: 'var(--text-secondary)', fontSize: 10, fontWeight: 600 },
      labelBgStyle: { fill: 'var(--bg-surface)', fillOpacity: 0.94 },
      labelBgPadding: [4, 2] as [number, number],
      labelBgBorderRadius: 4,
      markerEnd: { type: MarkerType.ArrowClosed, color: e.color },
    }));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fitView({ padding: 0.14, duration: 220 });
    }, 50);
    return () => window.clearTimeout(timer);
  }, [fitView]);

  return (
    <section className="card" aria-label="Integration Dependency Architecture" style={{ marginBottom: 18 }}>
      <div className="card-header">
        <div className="card-title-wrap">
          <div className="card-title">
            <GitBranch size={17} style={{ color: 'var(--accent-primary)' }} />
            Integration Dependency &amp; Infrastructure Map
          </div>
          <div className="card-subtitle">
            Click any planned or demo service node to inspect configuration details, health history, and security notes
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <StatusBadge variant="info">SIMULATED TOPOLOGY</StatusBadge>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void zoomIn({ duration: 180 })}
            aria-label="Zoom in dependency map"
          >
            <ZoomIn size={13} /> Zoom In
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void zoomOut({ duration: 180 })}
            aria-label="Zoom out dependency map"
          >
            <ZoomOut size={13} /> Zoom Out
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void fitView({ padding: 0.14, duration: 220 })}
          >
            <Maximize2 size={13} /> Fit View
          </button>
        </div>
      </div>

      <div className="card-body">
        <div className="reactflow-wrapper" style={{ height: 'clamp(360px, 50vh, 455px)' }}>
          <ReactFlow
            colorMode={theme}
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
              bgColor="var(--bg-surface)"
              nodeColor="var(--bg-surface-secondary)"
              nodeStrokeColor="var(--border-strong)"
              nodeBorderRadius={4}
              maskColor={
                theme === 'dark' ? 'rgba(9, 12, 18, 0.72)' : 'rgba(226, 234, 243, 0.68)'
              }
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
