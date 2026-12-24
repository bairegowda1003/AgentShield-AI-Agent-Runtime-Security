import type {
  AgentIdentity,
  AppNotification,
  ApprovalRequest,
  AuditRecord,
  BaselineComparisonRow,
  CommandCenterSnapshot,
  DataSourceMeta,
  HistoricalTestRun,
  IntegrationConfig,
  PolicyHistoryEntry,
  SecurityEvent,
  SecurityPolicy,
  SecurityRecommendation,
  ThreatDetection,
  VerificationScenario,
} from '@/types/domain';
import {
  DEMO_ACTIVITY_24H,
  DEMO_ACTIVITY_30D,
  DEMO_ACTIVITY_7D,
  DEMO_AGENTS,
  DEMO_APPROVALS,
  DEMO_AUDIT_SEED,
  DEMO_EVENTS,
  DEMO_HISTORICAL_RUNS,
  DEMO_INTEGRATIONS,
  DEMO_NOTIFICATIONS,
  DEMO_POLICIES,
  DEMO_POLICY_HISTORY,
  DEMO_RECOMMENDATIONS,
  DEMO_THREATS,
  DEMO_VERIFICATION_SCENARIOS,
  ILLUSTRATIVE_BASELINE_COMPARISON,
} from '@/services/mock/demoData';
import { apiFetch, DATA_MODE } from './client';
import { buildAuditPayloadString, computeSha256Hex, GENESIS_AUDIT_HASH } from '@/utils/hash';

export interface ServiceResult<T> {
  data: T;
  meta: DataSourceMeta;
}

export interface WorkspaceBootstrapPayload {
  agents: AgentIdentity[];
  policies: SecurityPolicy[];
  policyHistory: PolicyHistoryEntry[];
  threats: ThreatDetection[];
  events: SecurityEvent[];
  approvals: ApprovalRequest[];
  auditRecords: AuditRecord[];
  scenarios: VerificationScenario[];
  historicalRuns: HistoricalTestRun[];
  baselines: BaselineComparisonRow[];
  integrations: IntegrationConfig[];
  notifications: AppNotification[];
}

function demoMeta(disclaimer: string): DataSourceMeta {
  return {
    mode: 'SIMULATED_DEMO',
    label: 'Frontend Demonstration Data',
    disclaimer,
    lastUpdated: new Date().toISOString(),
  };
}

export async function buildHashChainedAuditRecords(): Promise<AuditRecord[]> {
  let prevHash = GENESIS_AUDIT_HASH;
  const records: AuditRecord[] = [];
  for (const item of DEMO_AUDIT_SEED) {
    const payload = buildAuditPayloadString({
      sequence: item.sequence,
      timestamp: item.timestamp,
      agentName: item.agentName,
      tool: item.tool,
      action: item.action,
      decision: item.decision,
      previousHash: prevHash,
    });
    const currentHash = await computeSha256Hex(payload);
    records.push({
      ...item,
      previousHash: prevHash,
      currentHash,
      verificationStatus: 'VALID',
    });
    prevHash = currentHash;
  }
  return records;
}

export const agentShieldApi = {
  async getCommandCenterSnapshot(signal?: AbortSignal): Promise<ServiceResult<CommandCenterSnapshot>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<CommandCenterSnapshot>('/dashboard/summary', { signal });
      return {
        data,
        meta: {
          mode: 'LIVE_BACKEND',
          label: 'FastAPI Control Plane',
          disclaimer: 'Live observations from FastAPI backend.',
          lastUpdated: new Date().toISOString(),
        },
      };
    }

    const activeAgents = DEMO_AGENTS.filter((a) => a.status === 'ACTIVE').length;
    const blockedRequests = DEMO_AGENTS.reduce((acc, a) => acc + a.blockedToday, 0);
    const activeThreats = DEMO_THREATS.filter(
      (t) => t.status === 'OPEN' || t.status === 'INVESTIGATING'
    ).length;
    const pendingApprovals = DEMO_APPROVALS.filter((a) => a.status === 'PENDING').length;
    const passedTests = DEMO_VERIFICATION_SCENARIOS.filter((s) => s.status === 'PASS').length;
    const recommendations: SecurityRecommendation[] = DEMO_RECOMMENDATIONS.map((rec) => {
      if (rec.id === 'rec-02') {
        return {
          ...rec,
          title: `Review ${pendingApprovals} pending high-risk tool execution requests`,
        };
      }
      if (rec.id === 'rec-03') {
        return {
          ...rec,
          description: `${passedTests} of ${DEMO_VERIFICATION_SCENARIOS.length} security verification scenarios passed in demonstration; run remaining TEST-07 and TEST-08 probes.`,
        };
      }
      return rec;
    });

    return {
      data: {
        metrics: {
          totalAgents: DEMO_AGENTS.length,
          activeAgents,
          blockedRequests,
          activeThreats,
          pendingApprovals,
          postureScore: 88,
        },
        activity24h: DEMO_ACTIVITY_24H,
        activity7d: DEMO_ACTIVITY_7D,
        activity30d: DEMO_ACTIVITY_30D,
        recommendations,
      },
      meta: demoMeta('Displaying simulated demonstration telemetry. Backend FastAPI integration is pending.'),
    };
  },

  async listAgents(signal?: AbortSignal): Promise<ServiceResult<AgentIdentity[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<AgentIdentity[]>('/agents', { signal });
      return {
        data,
        meta: { mode: 'LIVE_BACKEND', label: 'FastAPI Agents', disclaimer: '', lastUpdated: new Date().toISOString() },
      };
    }
    return {
      data: DEMO_AGENTS,
      meta: demoMeta('Simulated agent registry fixtures.'),
    };
  },

  async listPolicies(signal?: AbortSignal): Promise<ServiceResult<SecurityPolicy[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<SecurityPolicy[]>('/policies', { signal });
      return {
        data,
        meta: { mode: 'LIVE_BACKEND', label: 'FastAPI Policies', disclaimer: '', lastUpdated: new Date().toISOString() },
      };
    }
    return {
      data: DEMO_POLICIES,
      meta: demoMeta('Simulated policy engine fixtures.'),
    };
  },

  async listPolicyHistory(signal?: AbortSignal): Promise<ServiceResult<PolicyHistoryEntry[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<PolicyHistoryEntry[]>('/policies/history', { signal });
      return {
        data,
        meta: { mode: 'LIVE_BACKEND', label: 'FastAPI Policy History', disclaimer: '', lastUpdated: new Date().toISOString() },
      };
    }
    return {
      data: DEMO_POLICY_HISTORY,
      meta: demoMeta('Simulated policy audit history.'),
    };
  },

  async listThreats(signal?: AbortSignal): Promise<ServiceResult<ThreatDetection[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<ThreatDetection[]>('/threats', { signal });
      return {
        data,
        meta: { mode: 'LIVE_BACKEND', label: 'FastAPI Threats', disclaimer: '', lastUpdated: new Date().toISOString() },
      };
    }
    return {
      data: DEMO_THREATS,
      meta: demoMeta('Simulated threat detection records for demonstration only.'),
    };
  },

  async listEvents(signal?: AbortSignal): Promise<ServiceResult<SecurityEvent[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<SecurityEvent[]>('/events', { signal });
      return {
        data,
        meta: { mode: 'LIVE_BACKEND', label: 'FastAPI Events', disclaimer: '', lastUpdated: new Date().toISOString() },
      };
    }
    return {
      data: DEMO_EVENTS,
      meta: demoMeta('Simulated gateway interception events.'),
    };
  },

  async listApprovals(signal?: AbortSignal): Promise<ServiceResult<ApprovalRequest[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<ApprovalRequest[]>('/governance/approvals', { signal });
      return {
        data,
        meta: { mode: 'LIVE_BACKEND', label: 'FastAPI Approvals', disclaimer: '', lastUpdated: new Date().toISOString() },
      };
    }
    return {
      data: DEMO_APPROVALS,
      meta: demoMeta('Simulated approval workflow records.'),
    };
  },

  async listAuditRecords(signal?: AbortSignal): Promise<ServiceResult<AuditRecord[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<AuditRecord[]>('/governance/audit', { signal });
      return {
        data,
        meta: { mode: 'LIVE_BACKEND', label: 'FastAPI Audit Log', disclaimer: '', lastUpdated: new Date().toISOString() },
      };
    }
    const records = await buildHashChainedAuditRecords();
    return {
      data: records,
      meta: demoMeta('SHA-256 hash-chained demonstration audit log computed locally in-browser.'),
    };
  },

  async listVerificationScenarios(signal?: AbortSignal): Promise<ServiceResult<VerificationScenario[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<VerificationScenario[]>('/verification/scenarios', { signal });
      return {
        data,
        meta: { mode: 'LIVE_BACKEND', label: 'FastAPI Verification', disclaimer: '', lastUpdated: new Date().toISOString() },
      };
    }
    return {
      data: DEMO_VERIFICATION_SCENARIOS,
      meta: demoMeta('Simulated security test scenarios. Illustrative comparative targets until backend experiments run.'),
    };
  },

  async listHistoricalRuns(signal?: AbortSignal): Promise<ServiceResult<HistoricalTestRun[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<HistoricalTestRun[]>('/verification/runs', { signal });
      return {
        data,
        meta: { mode: 'LIVE_BACKEND', label: 'FastAPI Test Runs', disclaimer: '', lastUpdated: new Date().toISOString() },
      };
    }
    return {
      data: DEMO_HISTORICAL_RUNS,
      meta: demoMeta('Seeded demonstration verification history.'),
    };
  },

  async getBaselineComparisons(signal?: AbortSignal): Promise<ServiceResult<BaselineComparisonRow[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<BaselineComparisonRow[]>('/verification/baselines', { signal });
      return {
        data,
        meta: { mode: 'LIVE_BACKEND', label: 'Live Benchmark Results', disclaimer: '', lastUpdated: new Date().toISOString() },
      };
    }
    return {
      data: ILLUSTRATIVE_BASELINE_COMPARISON,
      meta: demoMeta('Illustrative target comparison only — not fabricated live experiment output.'),
    };
  },

  async listIntegrations(signal?: AbortSignal): Promise<ServiceResult<IntegrationConfig[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<IntegrationConfig[]>('/integrations', { signal });
      return {
        data,
        meta: { mode: 'LIVE_BACKEND', label: 'FastAPI Integrations', disclaimer: '', lastUpdated: new Date().toISOString() },
      };
    }
    return {
      data: DEMO_INTEGRATIONS,
      meta: demoMeta('Frontend environment configuration view. Live services remain disconnected until backend setup.'),
    };
  },

  async listNotifications(signal?: AbortSignal): Promise<ServiceResult<AppNotification[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<AppNotification[]>('/notifications', { signal });
      return {
        data,
        meta: { mode: 'LIVE_BACKEND', label: 'FastAPI Notifications', disclaimer: '', lastUpdated: new Date().toISOString() },
      };
    }
    return {
      data: DEMO_NOTIFICATIONS,
      meta: demoMeta('Simulated alert notifications.'),
    };
  },

  async hydrateWorkspaceState(signal?: AbortSignal): Promise<ServiceResult<WorkspaceBootstrapPayload>> {
    const [
      agentsRes,
      policiesRes,
      policyHistoryRes,
      threatsRes,
      eventsRes,
      approvalsRes,
      auditRes,
      scenariosRes,
      runsRes,
      baselinesRes,
      integrationsRes,
      notificationsRes,
    ] = await Promise.all([
      this.listAgents(signal),
      this.listPolicies(signal),
      this.listPolicyHistory(signal),
      this.listThreats(signal),
      this.listEvents(signal),
      this.listApprovals(signal),
      this.listAuditRecords(signal),
      this.listVerificationScenarios(signal),
      this.listHistoricalRuns(signal),
      this.getBaselineComparisons(signal),
      this.listIntegrations(signal),
      this.listNotifications(signal),
    ]);

    return {
      data: {
        agents: agentsRes.data,
        policies: policiesRes.data,
        policyHistory: policyHistoryRes.data,
        threats: threatsRes.data,
        events: eventsRes.data,
        approvals: approvalsRes.data,
        auditRecords: auditRes.data,
        scenarios: scenariosRes.data,
        historicalRuns: runsRes.data,
        baselines: baselinesRes.data,
        integrations: integrationsRes.data,
        notifications: notificationsRes.data,
      },
      meta: agentsRes.meta,
    };
  },
};
