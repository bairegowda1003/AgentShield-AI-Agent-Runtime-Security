import React, { useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Network, Shield } from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import { DecisionBadge, StatusBadge } from '@/components/badges/StatusBadge';
import type { DecisionType } from '@/types/domain';

interface ArchNodeData extends Record<string, unknown> {
  label: string;
  role: string;
  boundary: string;
  description: string;
  permissions: string[];
  isGateway?: boolean;
}

const SecurityNode: React.FC<NodeProps<Node<ArchNodeData>>> = ({ data, selected }) => {
  return (
    <div className={`arch-node-card ${data.isGateway ? 'gateway' : ''} ${selected ? 'selected' : ''}`}>
      <Handle type="target" position={Position.Left} style={{ background: 'var(--accent-primary)' }} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span style={{ fontWeight: 700, fontSize: '0.84rem' }}>{data.label}</span>
        {data.isGateway && <Shield size={14} style={{ color: 'var(--accent-primary)' }} />}
      </div>
      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: 2 }}>{data.role}</div>
      <div className="mono" style={{ fontSize: '0.66rem', color: 'var(--accent-secondary)', marginTop: 4 }}>
        {data.boundary}
      </div>
      <Handle type="source" position={Position.Right} style={{ background: 'var(--accent-primary)' }} />
    </div>
  );
};

const nodeTypes = { securityNode: SecurityNode };

const CORE_NODES: Node<ArchNodeData>[] = [
  {
    id: 'user',
    type: 'securityNode',
    position: { x: 20, y: 210 },
    data: {
      label: 'User',
      role: 'Principal / Operator',
      boundary: 'External Trust Zone',
      description: 'Submits prompts or triggers autonomous workflows into the Agent runtime.',
      permissions: ['Submit task prompt', 'Approve or reject REVIEW actions'],
    },
  },
  {
    id: 'ai-agent',
    type: 'securityNode',
    position: { x: 240, y: 210 },
    data: {
      label: 'AI Agent',
      role: 'Autonomous Reasoning',
      boundary: 'Untrusted Execution Plane',
      description: 'Proposes tool invocations using its assigned model and identity token; has zero direct tool credentials.',
      permissions: ['Invoke Gateway proxy', 'Present SPIFFE/Ed25519/JWT token'],
    },
  },
  {
    id: 'gateway',
    type: 'securityNode',
    position: { x: 470, y: 210 },
    data: {
      label: 'AgentShield Gateway',
      role: 'Policy Enforcement Proxy',
      boundary: 'Control Plane Core',
      isGateway: true,
      description: 'Central runtime interception choke point mediating every agent-to-tool request.',
      permissions: ['Intercept 100% of tool calls', 'Orchestrate AuthN, Policy, Threat, Audit'],
    },
  },
  {
    id: 'identity-verifier',
    type: 'securityNode',
    position: { x: 720, y: 40 },
    data: {
      label: 'Identity Verifier',
      role: 'AuthN & Agent Registry',
      boundary: 'Control Plane Core',
      description: 'Validates cryptographic agent identity (SPIFFE X.509, Ed25519, Signed JWT) and active status.',
      permissions: ['Verify signatures', 'Reject unverified agents (Fail-Closed)'],
    },
  },
  {
    id: 'policy-engine',
    type: 'securityNode',
    position: { x: 720, y: 155 },
    data: {
      label: 'Policy Engine',
      role: 'Priority Rule Evaluator',
      boundary: 'Control Plane Core',
      description: 'Matches agent, tool pattern, and payload conditions to produce ALLOW, BLOCK, or REVIEW.',
      permissions: ['Evaluate priority rules', 'Enforce least-privilege tool scopes'],
    },
  },
  {
    id: 'threat-detector',
    type: 'securityNode',
    position: { x: 720, y: 270 },
    data: {
      label: 'Threat Detector',
      role: 'Injection & DLP Scanner',
      boundary: 'Control Plane Core',
      description: 'Detects direct/indirect prompt injection, anomalous call bursts, and sensitive PII leakage.',
      permissions: ['Inspect prompts & arguments', 'Raise severity flags to Gateway'],
    },
  },
  {
    id: 'approval-manager',
    type: 'securityNode',
    position: { x: 720, y: 385 },
    data: {
      label: 'Approval Manager',
      role: 'Human-in-the-Loop Gate',
      boundary: 'Governance Plane',
      description: 'Holds REVIEW decisions in suspension until an authorized reviewer confirms or rejects.',
      permissions: ['Queue high-risk actions', 'Record reviewer rationale'],
    },
  },
  {
    id: 'external-tools',
    type: 'securityNode',
    position: { x: 1000, y: 120 },
    data: {
      label: 'External Tools',
      role: 'Sandboxed Connectors',
      boundary: 'Protected Target Zone',
      description: 'Web search, Git diff, CSV exporter, SIEM, and email connectors reachable only via Gateway.',
      permissions: ['Execute ALLOW / APPROVED calls only'],
    },
  },
  {
    id: 'audit-engine',
    type: 'securityNode',
    position: { x: 1000, y: 265 },
    data: {
      label: 'Audit Engine',
      role: 'SHA-256 Hash Chaining',
      boundary: 'Immutable Evidence Plane',
      description: 'Computes SHA-256 hash links across every security decision for tamper-evident auditability.',
      permissions: ['Append hash-linked events', 'Verify chain integrity'],
    },
  },
  {
    id: 'database',
    type: 'securityNode',
    position: { x: 1000, y: 395 },
    data: {
      label: 'Database',
      role: 'PostgreSQL Store',
      boundary: 'Persistence Tier',
      description: 'Stores registered identities, versioned policies, approval states, and chained audit records.',
      permissions: ['Persist governance state', 'Isolated from direct agent SQL access'],
    },
  },
];

interface PathEdgeMeta {
  id: string;
  source: string;
  target: string;
  label: string;
  decision: DecisionType | 'CONTROL';
}

const CORE_EDGE_DEFS: PathEdgeMeta[] = [
  { id: 'e-user-agent', source: 'user', target: 'ai-agent', label: 'Task Prompt', decision: 'CONTROL' },
  { id: 'e-agent-gw', source: 'ai-agent', target: 'gateway', label: 'Tool Call Request', decision: 'CONTROL' },
  { id: 'e-gw-id', source: 'gateway', target: 'identity-verifier', label: 'Verify AuthN', decision: 'ALLOW' },
  { id: 'e-gw-pol', source: 'gateway', target: 'policy-engine', label: 'Evaluate Policy', decision: 'ALLOW' },
  { id: 'e-gw-thr', source: 'gateway', target: 'threat-detector', label: 'Scan Payload (BLOCK on threat)', decision: 'BLOCK' },
  { id: 'e-gw-apr', source: 'gateway', target: 'approval-manager', label: 'Hold for Review', decision: 'REVIEW' },
  { id: 'e-pol-tools', source: 'policy-engine', target: 'external-tools', label: 'ALLOW Execution', decision: 'ALLOW' },
  { id: 'e-apr-tools', source: 'approval-manager', target: 'external-tools', label: 'Human Approved', decision: 'REVIEW' },
  { id: 'e-gw-audit', source: 'gateway', target: 'audit-engine', label: 'Log Decision', decision: 'CONTROL' },
  { id: 'e-audit-db', source: 'audit-engine', target: 'database', label: 'Persist Hash Chain', decision: 'CONTROL' },
  { id: 'e-apr-db', source: 'approval-manager', target: 'database', label: 'Store Sign-Off', decision: 'REVIEW' },
];

export const AgentArchitecturePage: React.FC = () => {
  const { agents } = useAppState();
  const [viewMode, setViewMode] = useState<'control_plane' | 'agent_tools'>('control_plane');
  const [pathFilter, setPathFilter] = useState<'ALL' | DecisionType>('ALL');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('gateway');

  const agentToolGraph = useMemo(() => {
    const nodes: Node<ArchNodeData>[] = [
      {
        id: 'gw-hub',
        type: 'securityNode',
        position: { x: 430, y: 190 },
        data: {
          label: 'AgentShield Gateway',
          role: 'Central Tool Mediator',
          boundary: 'Control Plane',
          isGateway: true,
          description: 'Enforces tool bindings and runtime policies between all agents and external tools.',
          permissions: ['Inspect all agent-to-tool bindings'],
        },
      },
    ];
    const edges: Edge[] = [];
    const uniqueTools = Array.from(new Set(agents.flatMap((a) => a.assignedTools))).slice(0, 7);

    agents.slice(0, 5).forEach((agent, idx) => {
      const nodeId = `rel-${agent.id}`;
      nodes.push({
        id: nodeId,
        type: 'securityNode',
        position: { x: 40, y: 20 + idx * 95 },
        data: {
          label: agent.name,
          role: agent.model,
          boundary: agent.identityVerified ? 'Verified Identity' : 'Unverified (Blocked)',
          description: agent.permissionsSummary,
          permissions: agent.assignedTools,
        },
      });
      const decision: DecisionType = !agent.identityVerified
        ? 'BLOCK'
        : agent.riskTier === 'HIGH' || agent.riskTier === 'CRITICAL'
          ? 'REVIEW'
          : 'ALLOW';

      const color =
        decision === 'ALLOW' ? '#22c55e' : decision === 'BLOCK' ? '#ef4444' : '#f59e0b';

      edges.push({
        id: `edge-${nodeId}-gw`,
        source: nodeId,
        target: 'gw-hub',
        label: decision,
        animated: true,
        style: { stroke: color, strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      });
    });

    uniqueTools.forEach((tool, idx) => {
      const toolId = `tool-${tool}`;
      nodes.push({
        id: toolId,
        type: 'securityNode',
        position: { x: 800, y: 10 + idx * 74 },
        data: {
          label: tool,
          role: 'External Tool Connector',
          boundary: tool.includes('export') || tool.includes('quarantine') ? 'REVIEW Gated' : 'Scoped Access',
          description: `Sandboxed tool endpoint "${tool}" accessible only via Gateway authorization.`,
          permissions: ['Requires explicit agent tool binding'],
        },
      });
      const isGated = tool.includes('export') || tool.includes('email') || tool.includes('quarantine');
      const isSql = tool.includes('sql');
      const color = isSql ? '#ef4444' : isGated ? '#f59e0b' : '#22c55e';
      edges.push({
        id: `edge-gw-${toolId}`,
        source: 'gw-hub',
        target: toolId,
        label: isSql ? 'BLOCK/STRICT' : isGated ? 'REVIEW' : 'ALLOW',
        animated: true,
        style: { stroke: color, strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      });
    });

    return { nodes, edges };
  }, [agents]);

  const coreEdges = useMemo<Edge[]>(() => {
    return CORE_EDGE_DEFS.map((ed) => {
      const highlighted = pathFilter === 'ALL' || ed.decision === pathFilter;
      const color =
        ed.decision === 'ALLOW'
          ? '#22c55e'
          : ed.decision === 'BLOCK'
            ? '#ef4444'
            : ed.decision === 'REVIEW'
              ? '#f59e0b'
              : '#35d6d0';
      return {
        id: ed.id,
        source: ed.source,
        target: ed.target,
        label: ed.label,
        animated: highlighted,
        style: {
          stroke: color,
          strokeWidth: highlighted ? 2.2 : 1,
          opacity: highlighted ? 1 : 0.22,
        },
        labelStyle: { fill: 'var(--text-secondary)', fontSize: 11 },
        labelBgStyle: { fill: 'var(--bg-surface)', fillOpacity: 0.9 },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      };
    });
  }, [pathFilter]);

  const activeNodes = viewMode === 'control_plane' ? CORE_NODES : agentToolGraph.nodes;
  const activeEdges = viewMode === 'control_plane' ? coreEdges : agentToolGraph.edges;
  const selectedNode = activeNodes.find((n) => n.id === selectedNodeId) ?? activeNodes[0];

  return (
    <div>
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Agent Architecture</h1>
          <p className="workspace-subtitle">
            Interactive node-based visualization of AgentShield trust boundaries, decision paths, and agent-to-tool relationships.
          </p>
        </div>
        <div className="workspace-actions">
          <div className="tabs-bar">
            <button
              type="button"
              className={`tab-btn ${viewMode === 'control_plane' ? 'active' : ''}`}
              onClick={() => {
                setViewMode('control_plane');
                setSelectedNodeId('gateway');
              }}
            >
              Control Plane (10 Nodes)
            </button>
            <button
              type="button"
              className={`tab-btn ${viewMode === 'agent_tools' ? 'active' : ''}`}
              onClick={() => {
                setViewMode('agent_tools');
                setSelectedNodeId('gw-hub');
              }}
            >
              Agent-to-Tool Graph
            </button>
          </div>
        </div>
      </div>

      <DemoBanner message="Interactive React Flow architecture supporting touch drag, pinch/button zoom, and ALLOW / BLOCK / REVIEW edge highlighting." />

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
        <div className="tabs-bar" role="group" aria-label="Highlight decision paths">
          {(['ALL', 'ALLOW', 'BLOCK', 'REVIEW'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className={`tab-btn ${pathFilter === mode ? 'active' : ''}`}
              onClick={() => setPathFilter(mode)}
            >
              {mode === 'ALL' ? 'All Paths' : `${mode} Paths`}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <DecisionBadge decision="ALLOW" />
          <DecisionBadge decision="BLOCK" />
          <DecisionBadge decision="REVIEW" />
        </div>
      </div>

      <div className="architecture-layout">
        <div className="reactflow-wrapper">
          <ReactFlow
            nodes={activeNodes}
            edges={activeEdges}
            nodeTypes={nodeTypes}
            onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
            fitView
            fitViewOptions={{ padding: 0.16 }}
            minZoom={0.35}
            maxZoom={1.8}
            attributionPosition="bottom-left"
          >
            <Background color="var(--border-default)" gap={20} />
            <Controls showInteractive={false} />
            <MiniMap
              nodeColor="var(--bg-surface-secondary)"
              maskColor="rgba(16, 24, 36, 0.55)"
            />
          </ReactFlow>
        </div>

        <aside className="card" aria-label="Selected node details">
          <div className="card-header">
            <div className="card-title-wrap">
              <div className="card-title">
                <Network size={16} style={{ color: 'var(--accent-primary)' }} />
                Node Inspector
              </div>
              <div className="card-subtitle">Tap or click any node to inspect controls</div>
            </div>
          </div>
          {selectedNode && (
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '1.04rem' }}>{selectedNode.data.label}</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {selectedNode.data.role}
                </div>
              </div>

              <div>
                <StatusBadge variant="cyan">{selectedNode.data.boundary}</StatusBadge>
              </div>

              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                {selectedNode.data.description}
              </p>

              <div>
                <div className="form-label" style={{ marginBottom: 6 }}>
                  Permissions &amp; Responsibilities
                </div>
                <ul style={{ paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 5, fontSize: '0.82rem' }}>
                  {selectedNode.data.permissions.map((perm) => (
                    <li key={perm}>{perm}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
