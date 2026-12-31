import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import { StatusBadge } from '@/components/badges/StatusBadge';
import {
  FLOW_SCENARIOS,
  type ArchitectureLayerKey,
  type EdgePathKind,
} from './architectureConstants';
import { ArchitectureCanvas } from './ArchitectureCanvas';
import { NodeInspectorPanel } from './NodeInspectorPanel';
import { RequestFlowSimulatorPanel } from './RequestFlowSimulatorPanel';
import { TechnologyStackSection } from './TechnologyStackSection';

export const AgentArchitecturePage: React.FC = () => {
  const { agents, isRefreshing, refreshDashboard } = useAppState();
  const { pushToast } = useToast();

  const [viewMode, setViewMode] = useState<'control_plane' | 'agent_tools'>('control_plane');
  const [pathFilter, setPathFilter] = useState<'ALL' | EdgePathKind>('ALL');
  const [activeLayerFilter, setActiveLayerFilter] = useState<'ALL' | ArchitectureLayerKey>('ALL');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('gateway');

  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(FLOW_SCENARIOS[0].id);
  const [isSimRunning, setIsSimRunning] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState<number | null>(null);

  const activeScenario =
    FLOW_SCENARIOS.find((s) => s.id === selectedScenarioId) ?? FLOW_SCENARIOS[0];

  useEffect(() => {
    if (!isSimRunning) return;

    const timer = window.setTimeout(() => {
      setActiveStepIndex((prev) => {
        const next = prev === null ? 0 : prev + 1;
        if (next >= activeScenario.steps.length) {
          setIsSimRunning(false);
          pushToast({
            title: `Flow Simulation Complete: ${activeScenario.finalDecision}`,
            description: `${activeScenario.name} traced across ${activeScenario.steps.length} security steps.`,
            tone:
              activeScenario.finalDecision === 'ALLOW'
                ? 'success'
                : activeScenario.finalDecision === 'BLOCK'
                  ? 'error'
                  : 'warning',
          });
          return prev;
        }
        const stepNodeId = activeScenario.steps[next]?.nodeId;
        if (stepNodeId) setSelectedNodeId(stepNodeId);
        return next;
      });
    }, 780);

    return () => window.clearTimeout(timer);
  }, [isSimRunning, activeStepIndex, activeScenario, pushToast]);

  const handleRunScenario = () => {
    if (viewMode !== 'control_plane') {
      setViewMode('control_plane');
    }
    setActiveLayerFilter('ALL');
    setPathFilter('ALL');
    setActiveStepIndex(0);
    setSelectedNodeId(activeScenario.steps[0]?.nodeId ?? 'user');
    setIsSimRunning(true);
  };

  const handleStopResetSimulation = () => {
    setIsSimRunning(false);
    setActiveStepIndex(null);
  };

  const handleSelectScenario = (scenarioId: string) => {
    setIsSimRunning(false);
    setActiveStepIndex(null);
    setSelectedScenarioId(scenarioId);
  };

  const handleJumpToStep = (stepIndex: number, nodeId: string) => {
    if (viewMode !== 'control_plane') {
      setViewMode('control_plane');
    }
    setIsSimRunning(false);
    setActiveStepIndex(stepIndex);
    setSelectedNodeId(nodeId);
  };

  const handleResetCanvasAll = () => {
    setIsSimRunning(false);
    setActiveStepIndex(null);
    setPathFilter('ALL');
    setActiveLayerFilter('ALL');
    setSelectedNodeId(viewMode === 'control_plane' ? 'gateway' : 'gw-hub');
  };

  return (
    <div>
      {/* Header */}
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Agent Architecture</h1>
          <p className="workspace-subtitle">
            Interactive node-based visualization of AgentShield runtime security layers, trust boundaries, and request mediation flows.
          </p>
        </div>

        <div className="workspace-actions">
          <StatusBadge variant="warning">DEMO DATA / SIMULATED ARCHITECTURE</StatusBadge>
          <div className="tabs-bar">
            <button
              type="button"
              className={`tab-btn ${viewMode === 'control_plane' ? 'active' : ''}`}
              onClick={() => {
                setViewMode('control_plane');
                setSelectedNodeId('gateway');
              }}
            >
              Control Plane (11 Nodes)
            </button>
            <button
              type="button"
              className={`tab-btn ${viewMode === 'agent_tools' ? 'active' : ''}`}
              onClick={() => {
                handleStopResetSimulation();
                setViewMode('agent_tools');
                setSelectedNodeId('gw-hub');
              }}
            >
              Agent-to-Tool Graph
            </button>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={refreshDashboard}
            disabled={isRefreshing}
          >
            <RefreshCw size={14} className={isRefreshing ? 'spin' : undefined} />
            Refresh
          </button>
        </div>
      </div>

      <DemoBanner
        tag="ARCHITECTURE & FLOW SIMULATOR"
        message="This interactive React Flow blueprint models AgentShield's implemented FastAPI + SQLite/SQLAlchemy security boundary alongside deterministic in-browser Flow Simulator scenarios. External LangGraph orchestration, PostgreSQL migration, and OpenTelemetry export are future deployment extensions."
      />

      {/* Controlled Request Flow Simulator */}
      <RequestFlowSimulatorPanel
        selectedScenarioId={selectedScenarioId}
        onSelectScenario={handleSelectScenario}
        isRunning={isSimRunning}
        activeStepIndex={activeStepIndex}
        onRunScenario={handleRunScenario}
        onStopReset={handleStopResetSimulation}
        onJumpToStep={handleJumpToStep}
      />

      {/* Interactive Canvas + Node Inspector */}
      <div className="architecture-layout">
        <ArchitectureCanvas
          viewMode={viewMode}
          agents={agents}
          selectedNodeId={selectedNodeId}
          onSelectNode={setSelectedNodeId}
          pathFilter={pathFilter}
          onChangePathFilter={setPathFilter}
          activeLayerFilter={activeLayerFilter}
          onChangeLayerFilter={setActiveLayerFilter}
          activeScenario={activeStepIndex !== null ? activeScenario : null}
          activeStepIndex={activeStepIndex}
          onResetAll={handleResetCanvasAll}
        />

        <NodeInspectorPanel
          selectedNodeId={selectedNodeId}
          viewMode={viewMode}
          agents={agents}
        />
      </div>

      {/* Security Layers & Technology Stack Mapping */}
      <TechnologyStackSection />
    </div>
  );
};
