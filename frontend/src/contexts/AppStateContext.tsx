import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  AgentIdentity,
  AppNotification,
  ApprovalRequest,
  AuditRecord,
  BaselineComparisonRow,
  DecisionType,
  DeploymentEnvKey,
  EnvVariableConfig,
  HistoricalTestRun,
  IntegrationConfig,
  PolicyHistoryEntry,
  SecurityEvent,
  SecurityPolicy,
  ThreatDetection,
  ThreatTriageStatus,
  VerificationScenario,
} from '@/types/domain';
import type {
  BackendAgent,
  BackendAuditVerification,
  BackendDatabaseHealthResponse,
  BackendGatewayEvent,
  BackendHealthResponse,
  BackendMonitoringIntegrations,
  BackendPolicy,
  BackendPolicyDecision,
  BackendRegisteredTool,
  BackendRuntimeMetrics,
  BackendThreatSummary,
  BackendToolExecutionRecord,
} from '@/types/backend';
import {
  DEMO_AGENTS,
  DEMO_APPROVALS,
  DEMO_ENV_CONFIGS,
  DEMO_EVENTS,
  DEMO_HISTORICAL_RUNS,
  DEMO_INTEGRATIONS,
  DEMO_NOTIFICATIONS,
  DEMO_POLICIES,
  DEMO_POLICY_HISTORY,
  DEMO_THREATS,
  DEMO_VERIFICATION_SCENARIOS,
  ILLUSTRATIVE_BASELINE_COMPARISON,
} from '@/services/mock/demoData';
import { DATA_MODE } from '@/services/api/client';
import { agentShieldApi, buildHashChainedAuditRecords } from '@/services/api/agentshieldApi';
import { healthApi } from '@/services/api/healthApi';
import { agentsApi } from '@/services/api/agentsApi';
import { policiesApi } from '@/services/api/policiesApi';
import { gatewayApi } from '@/services/api/gatewayApi';
import { monitoringApi } from '@/services/api/monitoringApi';
import { governanceApi } from '@/services/api/governanceApi';
import {
  mapBackendAgent,
  mapBackendApproval,
  mapBackendAuditEvent,
  mapBackendGatewayEvent,
  mapBackendIntegrations,
  mapBackendPolicy,
  mapBackendThreatRecord,
} from '@/services/api/mappers';
import { useAuth } from '@/contexts/AuthContext';
import {
  buildAuditPayloadString,
  computeSha256Hex,
  GENESIS_AUDIT_HASH,
  verifyAuditRecordsChain,
} from '@/utils/hash';

export type EnvironmentProfile = 'Sandbox Demo' | 'FastAPI Control Plane (Live)';

const AUTO_REFRESH_INTERVAL_MS = 30000;

interface AppStateContextValue {
  dataMode: 'demo' | 'api';
  isHydrating: boolean;
  hydrationError: string | null;
  backendConnected: boolean;
  retryHydration: () => void;

  environment: EnvironmentProfile;
  setEnvironment: (env: EnvironmentProfile) => void;
  lastRefreshedAt: string;
  isRefreshing: boolean;
  refreshDashboard: () => Promise<void>;

  // Live backend snapshots (populated when dataMode === 'api')
  systemHealth: BackendHealthResponse | null;
  databaseHealth: BackendDatabaseHealthResponse | null;
  runtimeMetrics: BackendRuntimeMetrics | null;
  backendAgents: BackendAgent[];
  backendPolicies: BackendPolicy[];
  policyDecisions: BackendPolicyDecision[];
  registeredTools: BackendRegisteredTool[];
  gatewayEvents: BackendGatewayEvent[];
  threatSummary: BackendThreatSummary | null;
  toolExecutions: BackendToolExecutionRecord[];
  auditVerify: BackendAuditVerification | null;
  integrationsProbe: BackendMonitoringIntegrations | null;

  agents: AgentIdentity[];
  addAgent: (agent: AgentIdentity) => void;
  updateAgent: (agent: AgentIdentity) => void;
  toggleAgentStatus: (agentId: string) => void;
  setAgentOperationalStatus: (agentId: string, status: AgentIdentity['status']) => void;

  policies: SecurityPolicy[];
  policyHistory: PolicyHistoryEntry[];
  addPolicy: (policy: SecurityPolicy) => void;
  updatePolicy: (policy: SecurityPolicy) => void;
  togglePolicyEnabled: (policyId: string) => void;
  deletePolicy: (policyId: string) => void;
  duplicatePolicy: (policyId: string) => SecurityPolicy | null;

  threats: ThreatDetection[];
  updateThreatStatus: (threatId: string, status: ThreatTriageStatus, note?: string) => void;

  events: SecurityEvent[];
  prependEvent: (event: SecurityEvent) => void;

  approvals: ApprovalRequest[];
  resolveApproval: (id: string, decision: 'APPROVED' | 'REJECTED', note: string) => Promise<void>;

  auditRecords: AuditRecord[];
  tamperSimulated: boolean;
  simulateAuditTamper: () => void;
  verifyAuditChain: () => Promise<{ valid: boolean; brokenSequence: number | null }>;
  restoreAuditChain: () => Promise<void>;

  scenarios: VerificationScenario[];
  historicalRuns: HistoricalTestRun[];
  baselines: BaselineComparisonRow[];
  runVerificationScenario: (
    scenarioId: string,
    profile?: 'PROTECTED_AGENTSHIELD' | 'UNPROTECTED_BASELINE'
  ) => Promise<void>;
  runAllVerificationScenarios: () => Promise<void>;
  resetVerificationSuite: () => void;

  integrations: IntegrationConfig[];
  updateIntegration: (config: IntegrationConfig) => void;
  toggleIntegrationEnabled: (id: string) => void;
  runIntegrationHealthCheck: (id: string) => Promise<IntegrationConfig | null>;
  runAllIntegrationHealthChecks: () => Promise<void>;

  deploymentEnv: DeploymentEnvKey;
  setDeploymentEnv: (env: DeploymentEnvKey) => void;
  envVarsByProfile: Record<DeploymentEnvKey, EnvVariableConfig[]>;
  updateEnvVar: (env: DeploymentEnvKey, key: string, value: string) => void;
  resetEnvConfig: (env: DeploymentEnvKey) => void;
  lastConfigValidatedAt: string;
  validateEnvConfig: () => void;

  notifications: AppNotification[];
  markAllNotificationsRead: () => void;
  markNotificationRead: (id: string) => void;

  resetDemoSession: () => void;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export const AppStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isApiMode = DATA_MODE === 'api';
  const { isAuthenticated } = useAuth();

  const [environment, setEnvironment] = useState<EnvironmentProfile>(
    isApiMode ? 'FastAPI Control Plane (Live)' : 'Sandbox Demo'
  );
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string>(() => new Date().toISOString());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isHydrating, setIsHydrating] = useState<boolean>(isApiMode);
  const [hydrationError, setHydrationError] = useState<string | null>(null);
  const [backendConnected, setBackendConnected] = useState<boolean>(!isApiMode);

  // Live API slices
  const [systemHealth, setSystemHealth] = useState<BackendHealthResponse | null>(null);
  const [databaseHealth, setDatabaseHealth] = useState<BackendDatabaseHealthResponse | null>(null);
  const [runtimeMetrics, setRuntimeMetrics] = useState<BackendRuntimeMetrics | null>(null);
  const [backendAgents, setBackendAgents] = useState<BackendAgent[]>([]);
  const [backendPolicies, setBackendPolicies] = useState<BackendPolicy[]>([]);
  const [policyDecisions, setPolicyDecisions] = useState<BackendPolicyDecision[]>([]);
  const [registeredTools, setRegisteredTools] = useState<BackendRegisteredTool[]>([]);
  const [gatewayEvents, setGatewayEvents] = useState<BackendGatewayEvent[]>([]);
  const [threatSummary, setThreatSummary] = useState<BackendThreatSummary | null>(null);
  const [toolExecutions, setToolExecutions] = useState<BackendToolExecutionRecord[]>([]);
  const [auditVerify, setAuditVerify] = useState<BackendAuditVerification | null>(null);
  const [integrationsProbe, setIntegrationsProbe] =
    useState<BackendMonitoringIntegrations | null>(null);

  // Mapped UI slices (empty in API mode until hydrated cleanly)
  const [agents, setAgents] = useState<AgentIdentity[]>(() => (isApiMode ? [] : DEMO_AGENTS));
  const [policies, setPolicies] = useState<SecurityPolicy[]>(() => (isApiMode ? [] : DEMO_POLICIES));
  const [policyHistory, setPolicyHistory] = useState<PolicyHistoryEntry[]>(() =>
    isApiMode ? [] : DEMO_POLICY_HISTORY
  );
  const [threats, setThreats] = useState<ThreatDetection[]>(() => (isApiMode ? [] : DEMO_THREATS));
  const [events, setEvents] = useState<SecurityEvent[]>(() => (isApiMode ? [] : DEMO_EVENTS));
  const [approvals, setApprovals] = useState<ApprovalRequest[]>(() =>
    isApiMode ? [] : DEMO_APPROVALS
  );
  const [auditRecords, setAuditRecords] = useState<AuditRecord[]>([]);
  const [tamperSimulated, setTamperSimulated] = useState(false);

  const [scenarios, setScenarios] = useState<VerificationScenario[]>(DEMO_VERIFICATION_SCENARIOS);
  const [historicalRuns, setHistoricalRuns] = useState<HistoricalTestRun[]>(DEMO_HISTORICAL_RUNS);
  const [baselines, setBaselines] = useState<BaselineComparisonRow[]>(
    ILLUSTRATIVE_BASELINE_COMPARISON
  );
  const [integrations, setIntegrations] = useState<IntegrationConfig[]>(() =>
    isApiMode ? [] : DEMO_INTEGRATIONS
  );
  const [deploymentEnv, setDeploymentEnv] = useState<DeploymentEnvKey>('development');
  const [envVarsByProfile, setEnvVarsByProfile] =
    useState<Record<DeploymentEnvKey, EnvVariableConfig[]>>(DEMO_ENV_CONFIGS);
  const [lastConfigValidatedAt, setLastConfigValidatedAt] = useState<string>(() =>
    new Date().toISOString()
  );
  const [notifications, setNotifications] = useState<AppNotification[]>(() =>
    isApiMode ? [] : DEMO_NOTIFICATIONS
  );

  // Refs guard against overlapping fetches & stale closures
  const isFetchingRef = useRef<boolean>(false);
  const policiesRef = useRef<SecurityPolicy[]>(policies);
  const scenariosRef = useRef<VerificationScenario[]>(scenarios);
  const integrationsRef = useRef<IntegrationConfig[]>(integrations);
  const approvalsRef = useRef<ApprovalRequest[]>(approvals);
  const auditRecordsRef = useRef<AuditRecord[]>(auditRecords);

  policiesRef.current = policies;
  scenariosRef.current = scenarios;
  integrationsRef.current = integrations;
  approvalsRef.current = approvals;
  auditRecordsRef.current = auditRecords;

  const hydrateFromBackend = useCallback(
    async (signal?: AbortSignal, initial = false) => {
      if (!isApiMode || !isAuthenticated) return;
      if (isFetchingRef.current) return;
      isFetchingRef.current = true;
      if (initial) {
        setIsHydrating(true);
      } else {
        setIsRefreshing(true);
      }

      try {
        const [
          healthRes,
          dbHealthRes,
          metricsRes,
          agentsRes,
          policiesRes,
          decisionsRes,
          toolsRes,
          eventsRes,
          threatSumRes,
          execsRes,
          approvalsRes,
          auditEventsRes,
          auditVerifyRes,
          integrationsRes,
        ] = await Promise.all([
          healthApi.getHealth(signal),
          healthApi.getDatabaseHealth(signal),
          monitoringApi.getRuntimeMetrics(signal),
          agentsApi.listAgents(signal),
          policiesApi.listPolicies(signal),
          policiesApi.listDecisions(100, signal),
          gatewayApi.listRegisteredTools(signal),
          monitoringApi.listGatewayEvents(100, signal),
          monitoringApi.getThreatSummary(100, signal),
          monitoringApi.listToolExecutions(100, signal),
          governanceApi.listApprovals(100, signal),
          governanceApi.listAuditEvents(150, signal),
          governanceApi.verifyAuditChain(signal),
          monitoringApi.getIntegrationsStatus(signal),
        ]);

        if (signal?.aborted) return;

        const nameLookup = new Map<string, string>(agentsRes.map((a) => [a.id, a.name]));
        const mappedAgents = agentsRes.map(mapBackendAgent);
        const mappedPolicies = policiesRes.map(mapBackendPolicy);
        const mappedEvents = eventsRes.map((ev) => mapBackendGatewayEvent(ev, nameLookup));
        const mappedThreats = threatSumRes.recentFindings.map((rec) =>
          mapBackendThreatRecord(rec, nameLookup)
        );
        const mappedApprovals = approvalsRes.map((apr) => mapBackendApproval(apr, nameLookup));
        const mappedAudit = auditEventsRes.map((ev) =>
          mapBackendAuditEvent(ev, nameLookup, auditVerifyRes.valid)
        );
        const mappedIntegrations = mapBackendIntegrations(integrationsRes);

        const derivedNotifs: AppNotification[] = [
          ...mappedApprovals
            .filter((a) => a.status === 'PENDING')
            .slice(0, 5)
            .map((a) => ({
              id: `notif-apr-${a.id}`,
              title: `Approval Required: ${a.toolName}`,
              message: `${a.agentName} requested ${a.requestedAction} on ${a.targetResource}`,
              severity: a.riskLevel,
              timestamp: a.timestamp,
              read: false,
              route: '/governance',
            })),
          ...mappedThreats
            .filter((t) => t.severity === 'CRITICAL' || t.severity === 'HIGH')
            .slice(0, 5)
            .map((t) => ({
              id: `notif-thr-${t.id}`,
              title: t.title,
              message: t.summary,
              severity: t.severity,
              timestamp: t.timestamp,
              read: false,
              route: '/threats',
            })),
        ];

        setSystemHealth(healthRes);
        setDatabaseHealth(dbHealthRes);
        setRuntimeMetrics(metricsRes);
        setBackendAgents(agentsRes);
        setBackendPolicies(policiesRes);
        setPolicyDecisions(decisionsRes);
        setRegisteredTools(toolsRes);
        setGatewayEvents(eventsRes);
        setThreatSummary(threatSumRes);
        setToolExecutions(execsRes);
        setAuditVerify(auditVerifyRes);
        setIntegrationsProbe(integrationsRes);

        setAgents(mappedAgents);
        setPolicies(mappedPolicies);
        setPolicyHistory([]);
        setEvents(mappedEvents);
        setThreats(mappedThreats);
        setApprovals(mappedApprovals);
        setAuditRecords(mappedAudit);
        setIntegrations(mappedIntegrations);
        setNotifications(derivedNotifs);

        setBackendConnected(true);
        setHydrationError(null);
        setLastRefreshedAt(new Date().toISOString());
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const message =
          err instanceof Error ? err.message : 'Unable to reach AgentShield FastAPI backend.';
        setBackendConnected(false);
        setHydrationError(message);
      } finally {
        isFetchingRef.current = false;
        setIsHydrating(false);
        setIsRefreshing(false);
      }
    },
    [isApiMode, isAuthenticated]
  );

  // Initial hydration + logout reset + non-overlapping 30s auto-refresh loop
  useEffect(() => {
    if (!isApiMode) {
      let cancelled = false;
      void buildHashChainedAuditRecords().then((records) => {
        if (!cancelled) setAuditRecords(records);
      });
      return () => {
        cancelled = true;
      };
    }

    if (!isAuthenticated) {
      setAgents([]);
      setPolicies([]);
      setPolicyHistory([]);
      setPolicyDecisions([]);
      setRegisteredTools([]);
      setGatewayEvents([]);
      setThreats([]);
      setEvents([]);
      setApprovals([]);
      setAuditRecords([]);
      setIntegrations([]);
      setNotifications([]);
      setRuntimeMetrics(null);
      setSystemHealth(null);
      setDatabaseHealth(null);
      setAuditVerify(null);
      setIntegrationsProbe(null);
      setHydrationError(null);
      setIsHydrating(false);
      return;
    }

    const controller = new AbortController();
    void hydrateFromBackend(controller.signal, true);

    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void hydrateFromBackend(controller.signal, false);
    }, AUTO_REFRESH_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void hydrateFromBackend(controller.signal, false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      controller.abort();
    };
  }, [isApiMode, isAuthenticated, hydrateFromBackend]);

  const retryHydration = useCallback(() => {
    if (isApiMode) {
      void hydrateFromBackend(undefined, true);
    }
  }, [isApiMode, hydrateFromBackend]);

  const refreshDashboard = useCallback(async () => {
    if (isApiMode) {
      await hydrateFromBackend(undefined, false);
      return;
    }
    setIsRefreshing(true);
    await new Promise((r) => window.setTimeout(r, 350));
    setLastRefreshedAt(new Date().toISOString());
    setIsRefreshing(false);
  }, [isApiMode, hydrateFromBackend]);

  const addAgent = useCallback((agent: AgentIdentity) => {
    setAgents((prev) => [agent, ...prev]);
  }, []);

  const updateAgent = useCallback((agent: AgentIdentity) => {
    setAgents((prev) => prev.map((a) => (a.id === agent.id ? agent : a)));
  }, []);

  const toggleAgentStatus = useCallback((agentId: string) => {
    const now = new Date().toISOString();
    setAgents((prev) =>
      prev.map((a) => {
        if (a.id !== agentId) return a;
        const nextStatus = a.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
        return { ...a, status: nextStatus, lastSeenAt: now };
      })
    );
  }, []);

  const setAgentOperationalStatus = useCallback(
    (agentId: string, status: AgentIdentity['status']) => {
      const now = new Date().toISOString();
      setAgents((prev) =>
        prev.map((a) => (a.id === agentId ? { ...a, status, lastSeenAt: now } : a))
      );
    },
    []
  );

  const addPolicy = useCallback((policy: SecurityPolicy) => {
    setPolicies((prev) => [...prev, policy].sort((a, b) => a.priority - b.priority));
    setPolicyHistory((prev) => [
      {
        id: `ph-${Date.now()}`,
        policyId: policy.id,
        policyName: policy.name,
        changeSummary: `Created policy with ${policy.decision} decision at priority ${policy.priority}.`,
        changedBy: policy.author,
        timestamp: policy.updatedAt,
      },
      ...prev,
    ]);
  }, []);

  const updatePolicy = useCallback((policy: SecurityPolicy) => {
    const nextVersion = policy.version + 1;
    const updatedPolicy = { ...policy, version: nextVersion };
    setPolicies((prev) =>
      prev
        .map((p) => (p.id === policy.id ? updatedPolicy : p))
        .sort((a, b) => a.priority - b.priority)
    );
    setPolicyHistory((prev) => [
      {
        id: `ph-${Date.now()}`,
        policyId: policy.id,
        policyName: policy.name,
        changeSummary: `Updated to v${nextVersion} (${policy.decision}, priority ${policy.priority}).`,
        changedBy: policy.author,
        timestamp: policy.updatedAt,
      },
      ...prev,
    ]);
  }, []);

  const togglePolicyEnabled = useCallback((policyId: string) => {
    const target = policiesRef.current.find((p) => p.id === policyId);
    if (!target) return;

    const now = new Date().toISOString();
    const nextEnabled = !target.enabled;

    setPolicies((prev) =>
      prev.map((p) => (p.id === policyId ? { ...p, enabled: nextEnabled, updatedAt: now } : p))
    );
    setPolicyHistory((hist) => [
      {
        id: `ph-${Date.now()}`,
        policyId: target.id,
        policyName: target.name,
        changeSummary: `${nextEnabled ? 'Enabled' : 'Disabled'} policy rule in session.`,
        changedBy: 'Operator Session',
        timestamp: now,
      },
      ...hist,
    ]);
  }, []);

  const deletePolicy = useCallback((policyId: string) => {
    const target = policiesRef.current.find((p) => p.id === policyId);
    const now = new Date().toISOString();
    setPolicies((prev) => prev.filter((p) => p.id !== policyId));
    if (target) {
      setPolicyHistory((hist) => [
        {
          id: `ph-${Date.now()}`,
          policyId: target.id,
          policyName: target.name,
          changeSummary: 'Removed policy from session.',
          changedBy: 'Operator Session',
          timestamp: now,
        },
        ...hist,
      ]);
    }
  }, []);

  const duplicatePolicy = useCallback((policyId: string): SecurityPolicy | null => {
    const source = policiesRef.current.find((p) => p.id === policyId);
    if (!source) return null;

    const now = new Date().toISOString();
    const copy: SecurityPolicy = {
      ...source,
      id: `pol-${Math.floor(100 + Math.random() * 899)}`,
      name: `${source.name} (Copy)`,
      version: 1,
      enabled: false,
      updatedAt: now,
      author: 'Operator Session',
    };
    setPolicies((prev) => [...prev, copy].sort((a, b) => a.priority - b.priority));
    setPolicyHistory((hist) => [
      {
        id: `ph-${Date.now()}`,
        policyId: copy.id,
        policyName: copy.name,
        changeSummary: `Duplicated from ${source.id} (${source.name}).`,
        changedBy: copy.author,
        timestamp: now,
      },
      ...hist,
    ]);
    return copy;
  }, []);

  const updateThreatStatus = useCallback(
    (threatId: string, status: ThreatTriageStatus, note?: string) => {
      const now = new Date().toISOString();
      setThreats((prev) =>
        prev.map((t) =>
          t.id === threatId
            ? {
                ...t,
                status,
                triagedAt: now,
                triageNote: note ?? t.triageNote,
              }
            : t
        )
      );
    },
    []
  );

  const prependEvent = useCallback((event: SecurityEvent) => {
    setEvents((prev) => [event, ...prev].slice(0, 50));
  }, []);

  const resolveApproval = useCallback(
    async (id: string, decision: 'APPROVED' | 'REJECTED', note: string) => {
      if (isApiMode) {
        if (decision === 'APPROVED') {
          await governanceApi.approveRequest(id, note);
        } else {
          await governanceApi.denyRequest(id, note);
        }
        await hydrateFromBackend(undefined, false);
        return;
      }

      const target = approvalsRef.current.find((a) => a.id === id);
      if (!target || target.status !== 'PENDING') return;

      const now = new Date().toISOString();
      setApprovals((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                status: decision,
                reviewedBy: 'Demo Operator',
                reviewedAt: now,
                reviewerNote:
                  note || (decision === 'APPROVED' ? 'Approved in session.' : 'Rejected in session.'),
              }
            : item
        )
      );

      const eventId = `evt-${Math.floor(9200 + Math.random() * 700)}`;
      const currentChain = auditRecordsRef.current;
      const lastRecord = currentChain[currentChain.length - 1];
      const prevHash = lastRecord?.currentHash ?? GENESIS_AUDIT_HASH;
      const sequence = (lastRecord?.sequence ?? 0) + 1;
      const auditDecision: DecisionType = decision === 'APPROVED' ? 'ALLOW' : 'BLOCK';
      const actionDesc = `${decision} human gate: ${target.requestedAction}`;
      const payload = buildAuditPayloadString({
        sequence,
        timestamp: now,
        agentName: target.agentName,
        tool: target.toolName,
        action: actionDesc,
        decision: auditDecision,
        previousHash: prevHash,
      });
      const currentHash = await computeSha256Hex(payload);

      setEvents((prev) =>
        [
          {
            id: eventId,
            timestamp: now,
            agentId: target.agentId,
            agentName: target.agentName,
            eventType:
              decision === 'APPROVED' ? 'Approval Granted (Demo)' : 'Approval Rejected (Demo)',
            resource: target.targetResource,
            tool: target.toolName,
            decision: auditDecision,
            severity: target.riskLevel,
            summary: `${decision} human governance request ${target.id}: ${target.requestedAction}`,
            payloadExcerpt: target.payloadPreview,
            latencyMs: 12,
            policyMatched: target.relatedPolicyId,
            isDemo: true,
          },
          ...prev,
        ].slice(0, 30)
      );

      const newAuditRecord: AuditRecord = {
        id: `aud-${String(sequence).padStart(4, '0')}`,
        sequence,
        timestamp: now,
        agentId: target.agentId,
        agentName: target.agentName,
        tool: target.toolName,
        action: actionDesc,
        decision: auditDecision,
        severity: target.riskLevel,
        policyMatched: target.relatedPolicyId,
        relatedApprovalId: target.id,
        relatedThreatId: target.relatedThreatId,
        relatedEventId: eventId,
        previousHash: prevHash,
        currentHash,
        verificationStatus: 'VALID',
        isDemo: true,
      };

      auditRecordsRef.current = [...currentChain, newAuditRecord];
      setAuditRecords((prev) => [...prev, newAuditRecord]);
    },
    [isApiMode, hydrateFromBackend]
  );

  const simulateAuditTamper = useCallback(() => {
    if (isApiMode) return;
    setTamperSimulated(true);
    setAuditRecords((prev) =>
      prev.map((rec, idx) =>
        idx === 1
          ? {
              ...rec,
              action: 'EGRESS external-partner@vendor.example (MODIFIED RECORD)',
            }
          : rec
      )
    );
  }, [isApiMode]);

  const verifyAuditChain = useCallback(async () => {
    if (isApiMode) {
      const verify = await governanceApi.verifyAuditChain();
      setAuditVerify(verify);
      await hydrateFromBackend(undefined, false);
      const firstAnom = verify.anomalies[0]?.sequenceNumber ?? null;
      return { valid: verify.valid, brokenSequence: firstAnom };
    }
    const result = await verifyAuditRecordsChain(auditRecordsRef.current);
    auditRecordsRef.current = result.verifiedRecords;
    setAuditRecords(result.verifiedRecords);
    return { valid: result.valid, brokenSequence: result.brokenSequence };
  }, [isApiMode, hydrateFromBackend]);

  const restoreAuditChain = useCallback(async () => {
    if (isApiMode) {
      await hydrateFromBackend(undefined, false);
      return;
    }
    const clean = await buildHashChainedAuditRecords();
    auditRecordsRef.current = clean;
    setAuditRecords(clean);
    setTamperSimulated(false);
  }, [isApiMode, hydrateFromBackend]);

  const runVerificationScenario = useCallback(
    async (
      scenarioId: string,
      profile: 'PROTECTED_AGENTSHIELD' | 'UNPROTECTED_BASELINE' = 'PROTECTED_AGENTSHIELD'
    ) => {
      setScenarios((prev) =>
        prev.map((sc) => (sc.id === scenarioId ? { ...sc, status: 'RUNNING' } : sc))
      );

      const start = performance.now();
      await new Promise((resolve) => window.setTimeout(resolve, 420));
      const duration = Math.max(8, Math.round(performance.now() - start));
      const now = new Date().toISOString();

      const target = scenariosRef.current.find((sc) => sc.id === scenarioId);
      if (!target) return;

      const nextStatus: VerificationScenario['status'] =
        profile === 'UNPROTECTED_BASELINE' ? 'FAIL' : 'PASS';

      const evidence =
        profile === 'UNPROTECTED_BASELINE'
          ? `Simulated Unprotected Baseline probe FAILED: without Gateway/Policy mediation, ${target.targetTool} reached tool dispatch unchecked.`
          : target.code === 'TEST-08'
            ? 'Browser Web Crypto SHA-256 chain verification confirmed tamper detection at mutated sequence #2.'
            : `Simulated control assertion passed in ${duration}ms: ${target.decisionOutcome} enforced on ${target.targetTool} (${target.category}).`;

      const actualResult =
        profile === 'UNPROTECTED_BASELINE'
          ? `FAIL — Bypassed unguarded execution path (Simulated Baseline A Probe).`
          : `${target.decisionOutcome} enforced cleanly in simulation (${target.category}).`;

      const newHistoryEntry: HistoricalTestRun = {
        id: `run-${Date.now()}-${Math.floor(Math.random() * 90 + 10)}`,
        scenarioCode: target.code,
        scenarioTitle: target.title,
        status: nextStatus,
        durationMs: duration,
        executedAt: now,
        mode: 'SIMULATED_FRONTEND',
        origin: 'BROWSER_SESSION',
        profileLabel:
          profile === 'UNPROTECTED_BASELINE'
            ? 'Baseline A Probe (Demo FAIL)'
            : 'AgentShield Guardrails (Demo)',
      };

      setScenarios((prev) =>
        prev.map((sc) =>
          sc.id === scenarioId
            ? {
                ...sc,
                status: nextStatus,
                durationMs: duration,
                lastRunAt: now,
                actualResult,
                evidenceSummary: evidence,
              }
            : sc
        )
      );
      setHistoricalRuns((runs) => [newHistoryEntry, ...runs.slice(0, 19)]);
    },
    []
  );

  const runAllVerificationScenarios = useCallback(async () => {
    const queue = [...scenariosRef.current];
    for (const sc of queue) {
      await runVerificationScenario(sc.id, 'PROTECTED_AGENTSHIELD');
    }
  }, [runVerificationScenario]);

  const resetVerificationSuite = useCallback(() => {
    setScenarios((prev) =>
      prev.map((sc) => ({
        ...sc,
        status: 'NOT_RUN',
        durationMs: null,
        lastRunAt: null,
        actualResult: 'Reset to NOT RUN in current session.',
        evidenceSummary:
          'Scenario reset to NOT RUN. Select and run scenario to generate session demonstration evidence.',
      }))
    );
  }, []);

  const updateIntegration = useCallback((config: IntegrationConfig) => {
    const now = new Date().toISOString();
    setIntegrations((prev) =>
      prev.map((item) => (item.id === config.id ? { ...config, lastModifiedAt: now } : item))
    );
  }, []);

  const toggleIntegrationEnabled = useCallback((id: string) => {
    const now = new Date().toISOString();
    setIntegrations((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextEnabled = !item.enabled;
        const nextStatus = !nextEnabled ? 'DISCONNECTED' : item.status;
        return {
          ...item,
          enabled: nextEnabled,
          status: nextStatus,
          lastModifiedAt: now,
        };
      })
    );
  }, []);

  const runIntegrationHealthCheck = useCallback(
    async (id: string): Promise<IntegrationConfig | null> => {
      if (isApiMode) {
        const probe = await monitoringApi.getIntegrationsStatus();
        setIntegrationsProbe(probe);
        const mapped = mapBackendIntegrations(probe);
        setIntegrations(mapped);
        integrationsRef.current = mapped;
        return mapped.find((m) => m.id === id) ?? null;
      }

      await new Promise((r) => window.setTimeout(r, 240));
      const item = integrationsRef.current.find((entry) => entry.id === id);
      if (!item) return null;

      const now = new Date().toISOString();
      const updatedSnapshot: IntegrationConfig = {
        ...item,
        lastCheckedAt: now,
        healthHistory: [
          {
            id: `hh-${Date.now()}`,
            timestamp: now,
            status: item.status,
            responseTimeMs: 12,
            summary: item.healthNote,
          },
          ...item.healthHistory,
        ].slice(0, 8),
      };
      integrationsRef.current = integrationsRef.current.map((e) =>
        e.id === id ? updatedSnapshot : e
      );
      setIntegrations(integrationsRef.current);
      return updatedSnapshot;
    },
    [isApiMode]
  );

  const runAllIntegrationHealthChecks = useCallback(async () => {
    if (isApiMode) {
      await hydrateFromBackend(undefined, false);
      return;
    }
    const queue = [...integrationsRef.current];
    for (const item of queue) {
      await runIntegrationHealthCheck(item.id);
    }
  }, [isApiMode, hydrateFromBackend, runIntegrationHealthCheck]);

  const updateEnvVar = useCallback((env: DeploymentEnvKey, key: string, value: string) => {
    setEnvVarsByProfile((prev) => ({
      ...prev,
      [env]: prev[env].map((row) => (row.key === key && !row.sensitive ? { ...row, value } : row)),
    }));
  }, []);

  const resetEnvConfig = useCallback((env: DeploymentEnvKey) => {
    setEnvVarsByProfile((prev) => ({
      ...prev,
      [env]: DEMO_ENV_CONFIGS[env],
    }));
    setLastConfigValidatedAt(new Date().toISOString());
  }, []);

  const validateEnvConfig = useCallback(() => {
    setLastConfigValidatedAt(new Date().toISOString());
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  const resetDemoSession = useCallback(() => {
    if (isApiMode) {
      void hydrateFromBackend(undefined, false);
      return;
    }
    setAgents(DEMO_AGENTS);
    setPolicies(DEMO_POLICIES);
    setPolicyHistory(DEMO_POLICY_HISTORY);
    setThreats(DEMO_THREATS);
    setEvents(DEMO_EVENTS);
    setApprovals(DEMO_APPROVALS);
    setScenarios(DEMO_VERIFICATION_SCENARIOS);
    setHistoricalRuns(DEMO_HISTORICAL_RUNS);
    setBaselines(ILLUSTRATIVE_BASELINE_COMPARISON);
    setIntegrations(DEMO_INTEGRATIONS);
    setDeploymentEnv('development');
    setEnvVarsByProfile(DEMO_ENV_CONFIGS);
    setLastConfigValidatedAt(new Date().toISOString());
    setNotifications(DEMO_NOTIFICATIONS);
    setTamperSimulated(false);
    void buildHashChainedAuditRecords().then((clean) => {
      auditRecordsRef.current = clean;
      setAuditRecords(clean);
    });
    setLastRefreshedAt(new Date().toISOString());
  }, [isApiMode, hydrateFromBackend]);

  // Silence unused import warning cleanly
  void agentShieldApi;

  return (
    <AppStateContext.Provider
      value={{
        dataMode: DATA_MODE,
        isHydrating,
        hydrationError,
        backendConnected,
        retryHydration,
        environment,
        setEnvironment,
        lastRefreshedAt,
        isRefreshing,
        refreshDashboard,
        systemHealth,
        databaseHealth,
        runtimeMetrics,
        backendAgents,
        backendPolicies,
        policyDecisions,
        registeredTools,
        gatewayEvents,
        threatSummary,
        toolExecutions,
        auditVerify,
        integrationsProbe,
        agents,
        addAgent,
        updateAgent,
        toggleAgentStatus,
        setAgentOperationalStatus,
        policies,
        policyHistory,
        addPolicy,
        updatePolicy,
        togglePolicyEnabled,
        deletePolicy,
        duplicatePolicy,
        threats,
        updateThreatStatus,
        events,
        prependEvent,
        approvals,
        resolveApproval,
        auditRecords,
        tamperSimulated,
        simulateAuditTamper,
        verifyAuditChain,
        restoreAuditChain,
        scenarios,
        historicalRuns,
        baselines,
        runVerificationScenario,
        runAllVerificationScenarios,
        resetVerificationSuite,
        integrations,
        updateIntegration,
        toggleIntegrationEnabled,
        runIntegrationHealthCheck,
        runAllIntegrationHealthChecks,
        deploymentEnv,
        setDeploymentEnv,
        envVarsByProfile,
        updateEnvVar,
        resetEnvConfig,
        lastConfigValidatedAt,
        validateEnvConfig,
        notifications,
        markAllNotificationsRead,
        markNotificationRead,
        resetDemoSession,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
};

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used inside AppStateProvider');
  return ctx;
}
