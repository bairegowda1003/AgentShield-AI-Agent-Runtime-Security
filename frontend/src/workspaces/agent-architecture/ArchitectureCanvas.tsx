import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  applyNodeChanges,
  Background,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Maximize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import type { AgentIdentity, DecisionType } from '@/types/domain';
import { DecisionBadge, StatusBadge } from '@/components/badges/StatusBadge';
import {
  ARCHITECTURE_EDGE_DEFS,
  ARCHITECTURE_LAYERS,
  ARCHITECTURE_NODE_DETAILS,
  type ArchitectureLayerKey,
  type EdgePathKind,
  type FlowSimulationScenario,
} from './architectureConstants';
import {
  LayerBandNode,
  PATH_KIND_COLOR,
  SecurityArchNode,
  type LayerGroupNodeData,
  type SecurityArchNodeData,
} from './ArchitectureNodes';

const nodeTypes = {
  securityNode: SecurityArchNode,
  layerBand: LayerBandNode,
};

interface ArchitectureCanvasInnerProps {
  viewMode: 'control_plane' | 'agent_tools';
  agents: AgentIdentity[];
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
  pathFilter: 'ALL' | EdgePathKind;
  onChangePathFilter: (filter: 'ALL' | EdgePathKind) => void;
  activeLayerFilter: 'ALL' | ArchitectureLayerKey;
  onChangeLayerFilter: (layer: 'ALL' | ArchitectureLayerKey) => void;
  activeScenario: FlowSimulationScenario | null;
  activeStepIndex: number | null;
  onResetAll: () => void;
}

function buildInitialControlNodes(): Node[] {
  const layerNodes: Node<LayerGroupNodeData>[] = ARCHITECTURE_LAYERS.map((layer) => ({
    id: `layer-${layer.key}`,
    type: 'layerBand',
    position: layer.position,
    selectable: false,
    draggable: false,
    focusable: false,
    zIndex: -1,
    style: { width: layer.width, height: layer.height },
    data: {
      label: layer.label,
      subtitle: layer.subtitle,
      highlighted: false,
    },
  }));

  const componentNodes: Node<SecurityArchNodeData>[] = ARCHITECTURE_NODE_DETAILS.map((comp) => ({
    id: comp.id,
    type: 'securityNode',
    position: comp.position,
    draggable: true,
    zIndex: 2,
    data: {
      label: comp.label,
      role: comp.shortRole,
      layerLabel: comp.layerLabel,
      layerKey: comp.layer,
      isGateway: comp.isGateway,
      simState: 'idle',
      dimmed: false,
    },
  }));

  return [...layerNodes, ...componentNodes];
}

const ArchitectureCanvasInner: React.FC<ArchitectureCanvasInnerProps> = ({
  viewMode,
  agents,
  selectedNodeId,
  onSelectNode,
  pathFilter,
  onChangePathFilter,
  activeLayerFilter,
  onChangeLayerFilter,
  activeScenario,
  activeStepIndex,
  onResetAll,
}) => {
  const { theme } = useTheme();
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const [controlPositions, setControlPositions] = useState<
    Record<string, { x: number; y: number }>
  >(() =>
    ARCHITECTURE_NODE_DETAILS.reduce(
      (acc, node) => {
        acc[node.id] = node.position;
        return acc;
      },
      {} as Record<string, { x: number; y: number }>
    )
  );

  // Determine active simulation steps/nodes/edges
  const simTrace = useMemo(() => {
    if (!activeScenario || activeStepIndex === null) {
      return {
        currentNodeId: null as string | null,
        visitedNodes: new Map<string, { stepNum: number; outcome: string }>(),
        activeEdgeId: null as string | null,
        visitedEdges: new Set<string>(),
      };
    }

    const visitedNodes = new Map<string, { stepNum: number; outcome: string }>();
    const visitedEdges = new Set<string>();
    const bounded = Math.min(activeStepIndex, activeScenario.steps.length - 1);

    for (let i = 0; i <= bounded; i += 1) {
      const st = activeScenario.steps[i];
      visitedNodes.set(st.nodeId, { stepNum: i + 1, outcome: st.stepOutcome });
      if (st.edgeId) visitedEdges.add(st.edgeId);
    }

    const currentStep = activeScenario.steps[bounded];
    return {
      currentNodeId: currentStep?.nodeId ?? null,
      visitedNodes,
      activeEdgeId: currentStep?.edgeId ?? null,
      visitedEdges,
    };
  }, [activeScenario, activeStepIndex]);

  const controlNodes = useMemo<Node[]>(() => {
    const base = buildInitialControlNodes();
    return base.map((node) => {
      if (node.type === 'layerBand') {
        const layerKey = node.id.replace('layer-', '') as ArchitectureLayerKey;
        return {
          ...node,
          data: {
            ...(node.data as LayerGroupNodeData),
            highlighted: activeLayerFilter === layerKey,
          },
        };
      }

      const data = node.data as SecurityArchNodeData;
      const customPos = controlPositions[node.id] ?? node.position;
      const visit = simTrace.visitedNodes.get(node.id);
      const isCurrent = simTrace.currentNodeId === node.id;

      let simState: SecurityArchNodeData['simState'] = 'idle';
      if (isCurrent) {
        if (visit?.outcome === 'BLOCKED') simState = 'blocked';
        else if (visit?.outcome === 'HELD') simState = 'review';
        else simState = 'active';
      } else if (visit) {
        simState =
          visit.outcome === 'BLOCKED'
            ? 'blocked'
            : visit.outcome === 'HELD'
              ? 'review'
              : 'visited';
      }

      const dimmedByLayer =
        activeLayerFilter !== 'ALL' && data.layerKey !== activeLayerFilter;
      const dimmedBySim =
        simTrace.currentNodeId !== null && !visit;

      return {
        ...node,
        position: customPos,
        selected: node.id === selectedNodeId,
        data: {
          ...data,
          simState,
          dimmed: dimmedByLayer || dimmedBySim,
          stepBadge: visit ? `Step ${visit.stepNum}` : undefined,
        },
      };
    });
  }, [controlPositions, activeLayerFilter, simTrace, selectedNodeId]);

  const controlEdges = useMemo<Edge[]>(() => {
    const isSimRunning = simTrace.currentNodeId !== null;
    return ARCHITECTURE_EDGE_DEFS.map((ed) => {
      const inSim = simTrace.visitedEdges.has(ed.id);
      const isActiveSimEdge = simTrace.activeEdgeId === ed.id;
      const highlightedByFilter = pathFilter === 'ALL' || ed.kind === pathFilter;
      const visible = isSimRunning ? inSim : highlightedByFilter;

      const color = PATH_KIND_COLOR[ed.kind];

      return {
        id: ed.id,
        type: 'smoothstep',
        source: ed.source,
        target: ed.target,
        sourceHandle: ed.sourceHandle,
        targetHandle: ed.targetHandle,
        label: ed.label,
        animated: isActiveSimEdge || (!isSimRunning && visible),
        style: {
          stroke: color,
          strokeWidth: isActiveSimEdge ? 3 : visible ? 2.1 : 1,
          opacity: visible ? 1 : 0.16,
        },
        labelStyle: { fill: 'var(--text-primary)', fontSize: 11, fontWeight: 600 },
        labelBgStyle: { fill: 'var(--bg-surface)', fillOpacity: 0.94, stroke: 'var(--border-default)' },
        labelBgPadding: [6, 3],
        labelBgBorderRadius: 4,
        markerEnd: { type: MarkerType.ArrowClosed, color },
      };
    });
  }, [pathFilter, simTrace]);

  const agentToolGraph = useMemo(() => {
    const nodes: Node<SecurityArchNodeData>[] = [
      {
        id: 'gw-hub',
        type: 'securityNode',
        position: { x: 430, y: 240 },
        selected: selectedNodeId === 'gw-hub',
        data: {
          label: 'AgentShield Security Gateway',
          role: 'Central Tool Mediator',
          layerLabel: 'Identity & Security Layer',
          isGateway: true,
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
        position: { x: 30, y: 20 + idx * 108 },
        selected: selectedNodeId === nodeId,
        data: {
          label: agent.name,
          role: agent.model,
          layerLabel: agent.identityVerified ? 'Verified Identity' : 'Unverified Identity',
        },
      });

      const decision: DecisionType = !agent.identityVerified
        ? 'BLOCK'
        : agent.riskTier === 'HIGH' || agent.riskTier === 'CRITICAL'
          ? 'REVIEW'
          : 'ALLOW';

      const color = PATH_KIND_COLOR[decision];
      edges.push({
        id: `edge-${nodeId}-gw`,
        type: 'smoothstep',
        source: nodeId,
        target: 'gw-hub',
        sourceHandle: 'right',
        targetHandle: 'left',
        label: decision,
        animated: pathFilter === 'ALL' || pathFilter === decision,
        style: {
          stroke: color,
          strokeWidth: pathFilter === 'ALL' || pathFilter === decision ? 2 : 1,
          opacity: pathFilter === 'ALL' || pathFilter === decision ? 1 : 0.2,
        },
        labelStyle: { fill: 'var(--text-primary)', fontSize: 11, fontWeight: 600 },
        labelBgStyle: { fill: 'var(--bg-surface)', fillOpacity: 0.94 },
        labelBgPadding: [6, 3],
        labelBgBorderRadius: 4,
        markerEnd: { type: MarkerType.ArrowClosed, color },
      });
    });

    uniqueTools.forEach((tool, idx) => {
      const toolId = `tool-${tool}`;
      nodes.push({
        id: toolId,
        type: 'securityNode',
        position: { x: 810, y: 16 + idx * 102 },
        selected: selectedNodeId === toolId,
        data: {
          label: tool,
          role: 'External Tool Connector',
          layerLabel: 'Tool & Infrastructure Layer',
        },
      });
      const isGated =
        tool.includes('export') || tool.includes('email') || tool.includes('quarantine');
      const isSql = tool.includes('sql');
      const decision: DecisionType = isSql ? 'BLOCK' : isGated ? 'REVIEW' : 'ALLOW';
      const color = PATH_KIND_COLOR[decision];
      edges.push({
        id: `edge-gw-${toolId}`,
        type: 'smoothstep',
        source: 'gw-hub',
        target: toolId,
        sourceHandle: 'right',
        targetHandle: 'left',
        label: isSql ? 'BLOCK / STRICT' : decision,
        animated: pathFilter === 'ALL' || pathFilter === decision,
        style: {
          stroke: color,
          strokeWidth: pathFilter === 'ALL' || pathFilter === decision ? 2 : 1,
          opacity: pathFilter === 'ALL' || pathFilter === decision ? 1 : 0.2,
        },
        labelStyle: { fill: 'var(--text-primary)', fontSize: 11, fontWeight: 600 },
        labelBgStyle: { fill: 'var(--bg-surface)', fillOpacity: 0.94 },
        labelBgPadding: [6, 3],
        labelBgBorderRadius: 4,
        markerEnd: { type: MarkerType.ArrowClosed, color },
      });
    });

    return { nodes, edges };
  }, [agents, selectedNodeId, pathFilter]);

  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      if (viewMode !== 'control_plane') return;
      const moved = applyNodeChanges(changes, controlNodes);
      const nextPositions: Record<string, { x: number; y: number }> = {};
      for (const n of moved) {
        if (n.type === 'securityNode') {
          nextPositions[n.id] = n.position;
        }
      }
      setControlPositions((prev) => ({ ...prev, ...nextPositions }));
    },
    [viewMode, controlNodes]
  );

  const handleResetLayout = () => {
    const initial = ARCHITECTURE_NODE_DETAILS.reduce(
      (acc, node) => {
        acc[node.id] = node.position;
        return acc;
      },
      {} as Record<string, { x: number; y: number }>
    );
    setControlPositions(initial);
    onResetAll();
    window.setTimeout(() => {
      void fitView({ padding: 0.06, duration: 280 });
    }, 30);
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fitView({ padding: 0.06, duration: 240 });
    }, 40);
    return () => window.clearTimeout(timer);
  }, [viewMode, fitView]);

  const activeNodes = viewMode === 'control_plane' ? controlNodes : agentToolGraph.nodes;
  const activeEdges = viewMode === 'control_plane' ? controlEdges : agentToolGraph.edges;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Path Highlighting & Viewport Controls */}
      <div className="arch-controls-bar">
        <div className="tabs-bar" role="group" aria-label="Highlight decision and processing paths">
          {(
            [
              { key: 'ALL', label: 'All Paths' },
              { key: 'PROCESSING', label: 'Normal Processing' },
              { key: 'ALLOW', label: 'ALLOW' },
              { key: 'BLOCK', label: 'BLOCK' },
              { key: 'REVIEW', label: 'REVIEW' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.key}
              type="button"
              className={`tab-btn ${pathFilter === mode.key ? 'active' : ''}`}
              onClick={() => onChangePathFilter(mode.key)}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void zoomIn({ duration: 200 })}
            aria-label="Zoom in architecture canvas"
          >
            <ZoomIn size={14} /> Zoom In
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void zoomOut({ duration: 200 })}
            aria-label="Zoom out architecture canvas"
          >
            <ZoomOut size={14} /> Zoom Out
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void fitView({ padding: 0.06, duration: 260 })}
          >
            <Maximize2 size={14} /> Fit View
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleResetLayout}>
            <RotateCcw size={14} /> Reset Layout
          </button>
        </div>
      </div>

      {/* Layer Focus Strip (Control Plane mode) */}
      {viewMode === 'control_plane' && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Filter by architecture layer">
            <button
              type="button"
              className={`btn btn-sm ${activeLayerFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => onChangeLayerFilter('ALL')}
            >
              All 6 Layers
            </button>
            {ARCHITECTURE_LAYERS.map((layer) => (
              <button
                key={layer.key}
                type="button"
                className={`btn btn-sm ${
                  activeLayerFilter === layer.key ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() =>
                  onChangeLayerFilter(activeLayerFilter === layer.key ? 'ALL' : layer.key)
                }
              >
                {layer.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <StatusBadge variant="cyan">Processing</StatusBadge>
            <DecisionBadge decision="ALLOW" />
            <DecisionBadge decision="BLOCK" />
            <DecisionBadge decision="REVIEW" />
          </div>
        </div>
      )}

      {/* React Flow Canvas */}
      <div className="reactflow-wrapper">
        <ReactFlow
          colorMode={theme}
          nodes={activeNodes}
          edges={activeEdges}
          nodeTypes={nodeTypes}
          onNodesChange={handleNodesChange}
          onNodeClick={(_e, node) => {
            if (node.type === 'securityNode') {
              onSelectNode(node.id);
            }
          }}
          fitView
          fitViewOptions={{ padding: 0.06 }}
          minZoom={0.32}
          maxZoom={1.9}
          attributionPosition="bottom-left"
        >
          <Background color="var(--border-default)" gap={20} />
        </ReactFlow>
      </div>
    </div>
  );
};

export const ArchitectureCanvas: React.FC<ArchitectureCanvasInnerProps> = (props) => {
  return (
    <ReactFlowProvider>
      <ArchitectureCanvasInner {...props} />
    </ReactFlowProvider>
  );
};
