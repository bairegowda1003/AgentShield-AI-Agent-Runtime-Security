import type {
  AgentIdentity,
  ApprovalRequest,
  AuditRecord,
  BaselineComparisonRow,
  CommandCenterSnapshot,
  DataSourceMeta,
  IntegrationConfig,
  SecurityEvent,
  SecurityPolicy,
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
  DEMO_INTEGRATIONS,
  DEMO_POLICIES,
  DEMO_RECOMMENDATIONS,
  DEMO_THREATS,
  DEMO_VERIFICATION_SCENARIOS,
  ILLUSTRATIVE_BASELINE_COMPARISON,
} from '@/services/mock/demoData';
import { apiFetch, DATA_MODE } from './client';
import { buildAuditPayloadString, computeSha256Hex } from '@/utils/hash';

export interface ServiceResult<T> {
  data: T;
  meta: DataSourceMeta;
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
  let prevHash = '0000000000000000000000000000000000000000000000000000000000000000';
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
  async getCommandCenterSnapshot(): Promise<ServiceResult<CommandCenterSnapshot>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<CommandCenterSnapshot>('/dashboard/summary');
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
        recommendations: DEMO_RECOMMENDATIONS,
      },
      meta: demoMeta('Displaying simulated demonstration telemetry. Backend FastAPI integration is pending.'),
    };
  },

  async listAgents(): Promise<ServiceResult<AgentIdentity[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<AgentIdentity[]>('/agents');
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

  async listPolicies(): Promise<ServiceResult<SecurityPolicy[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<SecurityPolicy[]>('/policies');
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

  async listThreats(): Promise<ServiceResult<ThreatDetection[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<ThreatDetection[]>('/threats');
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

  async listEvents(): Promise<ServiceResult<SecurityEvent[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<SecurityEvent[]>('/events');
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

  async listApprovals(): Promise<ServiceResult<ApprovalRequest[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<ApprovalRequest[]>('/governance/approvals');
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

  async listAuditRecords(): Promise<ServiceResult<AuditRecord[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<AuditRecord[]>('/governance/audit');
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

  async listVerificationScenarios(): Promise<ServiceResult<VerificationScenario[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<VerificationScenario[]>('/verification/scenarios');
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

  async getBaselineComparisons(): Promise<ServiceResult<BaselineComparisonRow[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<BaselineComparisonRow[]>('/verification/baselines');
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

  async listIntegrations(): Promise<ServiceResult<IntegrationConfig[]>> {
    if (DATA_MODE === 'api') {
      const data = await apiFetch<IntegrationConfig[]>('/integrations');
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
};
