import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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
import { buildHashChainedAuditRecords } from '@/services/api/agentshieldApi';
import { buildAuditPayloadString, computeSha256Hex } from '@/utils/hash';

export type EnvironmentProfile = 'Sandbox Demo' | 'Local FastAPI (Disconnected)';

interface AppStateContextValue {
  environment: EnvironmentProfile;
  setEnvironment: (env: EnvironmentProfile) => void;
  lastRefreshedAt: string;
  isRefreshing: boolean;
  refreshDashboard: () => void;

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
  const [environment, setEnvironment] = useState<EnvironmentProfile>('Sandbox Demo');
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string>(() => new Date().toISOString());
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [agents, setAgents] = useState<AgentIdentity[]>(DEMO_AGENTS);
  const [policies, setPolicies] = useState<SecurityPolicy[]>(DEMO_POLICIES);
  const [policyHistory, setPolicyHistory] = useState<PolicyHistoryEntry[]>(DEMO_POLICY_HISTORY);
  const [threats, setThreats] = useState<ThreatDetection[]>(DEMO_THREATS);
  const [events, setEvents] = useState<SecurityEvent[]>(DEMO_EVENTS);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>(DEMO_APPROVALS);
  const [auditRecords, setAuditRecords] = useState<AuditRecord[]>([]);
  const [tamperSimulated, setTamperSimulated] = useState(false);

  const [scenarios, setScenarios] = useState<VerificationScenario[]>(DEMO_VERIFICATION_SCENARIOS);
  const [historicalRuns, setHistoricalRuns] = useState<HistoricalTestRun[]>(DEMO_HISTORICAL_RUNS);
  const [baselines] = useState<BaselineComparisonRow[]>(ILLUSTRATIVE_BASELINE_COMPARISON);
  const [integrations, setIntegrations] = useState<IntegrationConfig[]>(DEMO_INTEGRATIONS);
  const [deploymentEnv, setDeploymentEnv] = useState<DeploymentEnvKey>('development');
  const [envVarsByProfile, setEnvVarsByProfile] =
    useState<Record<DeploymentEnvKey, EnvVariableConfig[]>>(DEMO_ENV_CONFIGS);
  const [lastConfigValidatedAt, setLastConfigValidatedAt] = useState<string>(() =>
    new Date().toISOString()
  );
  const [notifications, setNotifications] = useState<AppNotification[]>(DEMO_NOTIFICATIONS);

  useEffect(() => {
    void buildHashChainedAuditRecords().then(setAuditRecords);
  }, []);

  const refreshDashboard = useCallback(() => {
    setIsRefreshing(true);
    window.setTimeout(() => {
      setLastRefreshedAt(new Date().toISOString());
      setIsRefreshing(false);
    }, 450);
  }, []);

  const addAgent = useCallback((agent: AgentIdentity) => {
    setAgents((prev) => [agent, ...prev]);
  }, []);

  const updateAgent = useCallback((agent: AgentIdentity) => {
    setAgents((prev) => prev.map((a) => (a.id === agent.id ? agent : a)));
  }, []);

  const toggleAgentStatus = useCallback((agentId: string) => {
    setAgents((prev) =>
      prev.map((a) => {
        if (a.id !== agentId) return a;
        const nextStatus = a.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
        return { ...a, status: nextStatus, lastSeenAt: new Date().toISOString() };
      })
    );
  }, []);

  const setAgentOperationalStatus = useCallback(
    (agentId: string, status: AgentIdentity['status']) => {
      setAgents((prev) =>
        prev.map((a) =>
          a.id === agentId ? { ...a, status, lastSeenAt: new Date().toISOString() } : a
        )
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
      prev.map((p) => (p.id === policy.id ? updatedPolicy : p)).sort((a, b) => a.priority - b.priority)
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
    setPolicies((prev) =>
      prev.map((p) => {
        if (p.id !== policyId) return p;
        const nextEnabled = !p.enabled;
        setPolicyHistory((hist) => [
          {
            id: `ph-${Date.now()}`,
            policyId: p.id,
            policyName: p.name,
            changeSummary: nextEnabled ? 'Policy enabled.' : 'Policy disabled.',
            changedBy: 'Session Reviewer',
            timestamp: new Date().toISOString(),
          },
          ...hist,
        ]);
        return { ...p, enabled: nextEnabled, updatedAt: new Date().toISOString() };
      })
    );
  }, []);

  const deletePolicy = useCallback((policyId: string) => {
    setPolicies((prev) => {
      const target = prev.find((p) => p.id === policyId);
      if (target) {
        setPolicyHistory((hist) => [
          {
            id: `ph-${Date.now()}`,
            policyId: target.id,
            policyName: target.name,
            changeSummary: 'Policy removed from session demonstration registry.',
            changedBy: 'Session Reviewer',
            timestamp: new Date().toISOString(),
          },
          ...hist,
        ]);
      }
      return prev.filter((p) => p.id !== policyId);
    });
  }, []);

  const duplicatePolicy = useCallback(
    (policyId: string): SecurityPolicy | null => {
      const source = policies.find((p) => p.id === policyId);
      if (!source) return null;
      const now = new Date().toISOString();
      const maxNum = policies.reduce((max, p) => {
        const m = /^pol-(\d+)$/.exec(p.id);
        return m ? Math.max(max, Number(m[1])) : max;
      }, policies.length);
      const copy: SecurityPolicy = {
        ...source,
        id: `pol-${String(maxNum + 1).padStart(3, '0')}`,
        name: `${source.name} (Copy)`,
        enabled: false,
        version: 1,
        updatedAt: now,
        author: 'Session Reviewer',
      };
      setPolicies((prev) => [...prev, copy].sort((a, b) => a.priority - b.priority));
      setPolicyHistory((hist) => [
        {
          id: `ph-${Date.now()}`,
          policyId: copy.id,
          policyName: copy.name,
          changeSummary: `Duplicated from ${source.id} (created disabled for review).`,
          changedBy: 'Session Reviewer',
          timestamp: now,
        },
        ...hist,
      ]);
      return copy;
    },
    [policies]
  );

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
                triageNote: note !== undefined && note.trim() ? note.trim() : t.triageNote,
              }
            : t
        )
      );
    },
    []
  );

  const prependEvent = useCallback((event: SecurityEvent) => {
    setEvents((prev) => [event, ...prev].slice(0, 30));
  }, []);

  const resolveApproval = useCallback(
    async (id: string, decision: 'APPROVED' | 'REJECTED', note: string) => {
      const target = approvals.find((a) => a.id === id);
      if (!target || target.status !== 'PENDING') return;
      const now = new Date().toISOString();

      setApprovals((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                status: decision,
                reviewedBy: 'Baire Gowda (Reviewer)',
                reviewedAt: now,
                reviewerNote:
                  note || (decision === 'APPROVED' ? 'Approved in session.' : 'Rejected in session.'),
              }
            : item
        )
      );

      const eventId = `evt-${Math.floor(9200 + Math.random() * 700)}`;
      const lastRecord = auditRecords[auditRecords.length - 1];
      const prevHash =
        lastRecord?.currentHash ??
        '0000000000000000000000000000000000000000000000000000000000000000';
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
            eventType: decision === 'APPROVED' ? 'Approval Granted (Demo)' : 'Approval Rejected (Demo)',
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

      setAuditRecords((prev) => [
        ...prev,
        {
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
        },
      ]);
    },
    [approvals, auditRecords]
  );

  const simulateAuditTamper = useCallback(() => {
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
  }, []);

  const verifyAuditChain = useCallback(async () => {
    let brokenSequence: number | null = null;
    let expectedPrev = '0000000000000000000000000000000000000000000000000000000000000000';
    const verifiedRecords: AuditRecord[] = [];

    for (const rec of auditRecords) {
      const payload = buildAuditPayloadString({
        sequence: rec.sequence,
        timestamp: rec.timestamp,
        agentName: rec.agentName,
        tool: rec.tool,
        action: rec.action,
        decision: rec.decision,
        previousHash: rec.previousHash,
      });
      const recomputed = await computeSha256Hex(payload);
      const isChainOk = rec.previousHash === expectedPrev && recomputed === rec.currentHash;
      if (!isChainOk && brokenSequence === null) {
        brokenSequence = rec.sequence;
      }
      verifiedRecords.push({
        ...rec,
        verificationStatus: isChainOk ? 'VALID' : 'TAMPERED',
      });
      expectedPrev = rec.currentHash;
    }

    setAuditRecords(verifiedRecords);
    return { valid: brokenSequence === null, brokenSequence };
  }, [auditRecords]);

  const restoreAuditChain = useCallback(async () => {
    const clean = await buildHashChainedAuditRecords();
    setAuditRecords(clean);
    setTamperSimulated(false);
  }, []);

  const runVerificationScenario = useCallback(
    async (
      scenarioId: string,
      profile: 'PROTECTED_AGENTSHIELD' | 'UNPROTECTED_BASELINE' = 'PROTECTED_AGENTSHIELD'
    ) => {
      setScenarios((prev) =>
        prev.map((sc) => (sc.id === scenarioId ? { ...sc, status: 'RUNNING' } : sc))
      );

      const start = performance.now();
      await new Promise((resolve) => window.setTimeout(resolve, 520));
      const duration = Math.max(8, Math.round(performance.now() - start));
      const now = new Date().toISOString();

      const nextStatus: VerificationScenario['status'] =
        profile === 'UNPROTECTED_BASELINE' ? 'FAIL' : 'PASS';

      setScenarios((prev) =>
        prev.map((sc) => {
          if (sc.id !== scenarioId) return sc;
          const evidence =
            profile === 'UNPROTECTED_BASELINE'
              ? `Simulated Unprotected Baseline probe FAILED: without Gateway/Policy mediation, ${sc.targetTool} reached tool dispatch unchecked.`
              : sc.code === 'TEST-08'
                ? 'Browser Web Crypto SHA-256 chain verification confirmed tamper detection at mutated sequence #2.'
                : `Simulated control assertion passed in ${duration}ms: ${sc.decisionOutcome} enforced on ${sc.targetTool} (${sc.category}).`;

          const actualResult =
            profile === 'UNPROTECTED_BASELINE'
              ? `FAIL — Bypassed unguarded execution path (Simulated Baseline A Probe).`
              : `${sc.decisionOutcome} enforced cleanly in simulation (${sc.category}).`;

          setHistoricalRuns((runs) => [
            {
              id: `run-${Date.now()}-${Math.floor(Math.random() * 90 + 10)}`,
              scenarioCode: sc.code,
              scenarioTitle: sc.title,
              status: nextStatus,
              durationMs: duration,
              executedAt: now,
              mode: 'SIMULATED_FRONTEND',
              origin: 'BROWSER_SESSION',
              profileLabel:
                profile === 'UNPROTECTED_BASELINE'
                  ? 'Baseline A Probe (Demo FAIL)'
                  : 'AgentShield Guardrails (Demo)',
            },
            ...runs.slice(0, 19),
          ]);

          return {
            ...sc,
            status: nextStatus,
            durationMs: duration,
            lastRunAt: now,
            actualResult,
            evidenceSummary: evidence,
          };
        })
      );
    },
    []
  );

  const runAllVerificationScenarios = useCallback(async () => {
    for (const sc of scenarios) {
      await runVerificationScenario(sc.id, 'PROTECTED_AGENTSHIELD');
    }
  }, [scenarios, runVerificationScenario]);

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
    setIntegrations((prev) =>
      prev.map((item) =>
        item.id === config.id ? { ...config, lastModifiedAt: new Date().toISOString() } : item
      )
    );
  }, []);

  const toggleIntegrationEnabled = useCallback((id: string) => {
    const now = new Date().toISOString();
    setIntegrations((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextEnabled = !item.enabled;
        const nextStatus = !nextEnabled
          ? item.configured
            ? 'DISCONNECTED'
            : 'NOT_CONFIGURED'
          : item.category === 'SECURITY_SERVICE'
            ? item.id === 'int-identity'
              ? 'DEGRADED'
              : 'CONFIGURED_LOCAL'
            : item.configured
              ? 'DISCONNECTED'
              : 'NOT_CONFIGURED';
        return {
          ...item,
          enabled: nextEnabled,
          status: nextStatus,
          lastModifiedAt: now,
          healthNote: nextEnabled
            ? 'Enabled in frontend session demo configuration.'
            : 'Disabled by operator in frontend session state.',
        };
      })
    );
  }, []);

  const runIntegrationHealthCheck = useCallback(
    async (id: string): Promise<IntegrationConfig | null> => {
      await new Promise((r) => window.setTimeout(r, 260));
      const now = new Date().toISOString();
      let updatedSnapshot: IntegrationConfig | null = null;

      setIntegrations((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          let nextStatus = item.status;
          let responseTimeMs: number | null = null;
          let healthNote = item.healthNote;
          let diagnosticError: string | undefined;

          if (!item.configured) {
            nextStatus = 'NOT_CONFIGURED';
            responseTimeMs = null;
            healthNote =
              'Missing required configuration or credentials; configure metadata first (demo).';
            diagnosticError = 'Configuration incomplete (no live credentials or endpoint configured).';
          } else if (!item.enabled) {
            nextStatus = 'DISCONNECTED';
            responseTimeMs = null;
            healthNote = 'Integration is disabled in session state.';
            diagnosticError = 'Disabled by operator.';
          } else if (item.category === 'SECURITY_SERVICE') {
            responseTimeMs = item.id === 'int-audit' ? 9 : item.id === 'int-threat' ? 19 : 13;
            if (item.id === 'int-identity') {
              nextStatus = 'DEGRADED';
              healthNote =
                'Simulated check: UI verification flow ready, but demo agent agt-06 remains unverified.';
              diagnosticError = 'agt-06 identity status is UNVERIFIED.';
            } else {
              nextStatus = 'CONFIGURED_LOCAL';
              healthNote =
                'Simulated local UI check passed (frontend demonstration module responsive; backend PEP pending).';
              diagnosticError = undefined;
            }
          } else {
            nextStatus = 'DISCONNECTED';
            responseTimeMs = 142;
            healthNote =
              'Deterministic demo probe: external service unreachable from browser until FastAPI backend is started.';
            diagnosticError = `Simulated probe timeout reaching ${item.endpoint} (backend offline).`;
          }

          const entry = {
            id: `hh-${Date.now()}-${Math.floor(Math.random() * 90 + 10)}`,
            timestamp: now,
            status: nextStatus,
            responseTimeMs,
            summary: healthNote,
          };

          updatedSnapshot = {
            ...item,
            status: nextStatus,
            lastCheckedAt: now,
            responseTimeMs,
            healthNote,
            diagnosticError,
            healthHistory: [entry, ...item.healthHistory].slice(0, 8),
          };
          return updatedSnapshot;
        })
      );

      return updatedSnapshot;
    },
    []
  );

  const runAllIntegrationHealthChecks = useCallback(async () => {
    for (const item of integrations) {
      await runIntegrationHealthCheck(item.id);
    }
  }, [integrations, runIntegrationHealthCheck]);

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
    setAgents(DEMO_AGENTS);
    setPolicies(DEMO_POLICIES);
    setPolicyHistory(DEMO_POLICY_HISTORY);
    setThreats(DEMO_THREATS);
    setEvents(DEMO_EVENTS);
    setApprovals(DEMO_APPROVALS);
    setScenarios(DEMO_VERIFICATION_SCENARIOS);
    setHistoricalRuns(DEMO_HISTORICAL_RUNS);
    setIntegrations(DEMO_INTEGRATIONS);
    setDeploymentEnv('development');
    setEnvVarsByProfile(DEMO_ENV_CONFIGS);
    setLastConfigValidatedAt(new Date().toISOString());
    setNotifications(DEMO_NOTIFICATIONS);
    setTamperSimulated(false);
    void buildHashChainedAuditRecords().then(setAuditRecords);
    setLastRefreshedAt(new Date().toISOString());
  }, []);

  return (
    <AppStateContext.Provider
      value={{
        environment,
        setEnvironment,
        lastRefreshedAt,
        isRefreshing,
        refreshDashboard,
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
  if (!ctx) throw new Error('useAppState must be used within AppStateProvider');
  return ctx;
}
