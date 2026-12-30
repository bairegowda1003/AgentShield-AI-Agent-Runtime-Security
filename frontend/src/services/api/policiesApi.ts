import type {
  BackendPolicy,
  BackendPolicyAssignment,
  BackendPolicyDecision,
  BackendPolicyRule,
  SupportedToolAction,
} from '@/types/backend';
import { apiFetch } from './client';

export interface CreateBackendPolicyPayload {
  policyKey: string;
  name: string;
  description: string;
  priority: number;
  policyDefinition: {
    schemaVersion: '1.0';
    rules: BackendPolicyRule[];
  };
}

export interface OperatorEvaluatePolicyPayload {
  agentId: string;
  toolId: string;
  requestedAction: SupportedToolAction;
  requestedResource: string;
  requestedScope: string;
  presentedFingerprint?: string;
  approvalRequestId?: string;
  context?: Record<string, string>;
}

export const policiesApi = {
  async listPolicies(signal?: AbortSignal): Promise<BackendPolicy[]> {
    return apiFetch<BackendPolicy[]>('/policies', { signal });
  },

  async createPolicy(payload: CreateBackendPolicyPayload): Promise<BackendPolicy> {
    return apiFetch<BackendPolicy>('/policies', {
      method: 'POST',
      body: payload,
    });
  },

  async updatePolicy(
    policyId: string,
    payload: Partial<Omit<CreateBackendPolicyPayload, 'policyKey'>>
  ): Promise<BackendPolicy> {
    return apiFetch<BackendPolicy>(`/policies/${encodeURIComponent(policyId)}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  async activatePolicy(policyId: string): Promise<BackendPolicy> {
    return apiFetch<BackendPolicy>(`/policies/${encodeURIComponent(policyId)}/activate`, {
      method: 'POST',
    });
  },

  async deactivatePolicy(policyId: string): Promise<BackendPolicy> {
    return apiFetch<BackendPolicy>(`/policies/${encodeURIComponent(policyId)}/deactivate`, {
      method: 'POST',
    });
  },

  async listAssignments(
    policyId: string,
    signal?: AbortSignal
  ): Promise<BackendPolicyAssignment[]> {
    return apiFetch<BackendPolicyAssignment[]>(
      `/policies/${encodeURIComponent(policyId)}/assignments`,
      { signal }
    );
  },

  async assignPolicy(policyId: string, agentId: string): Promise<BackendPolicyAssignment> {
    return apiFetch<BackendPolicyAssignment>(
      `/policies/${encodeURIComponent(policyId)}/assignments`,
      {
        method: 'POST',
        body: { agentId },
      }
    );
  },

  async listDecisions(limit = 100, signal?: AbortSignal): Promise<BackendPolicyDecision[]> {
    return apiFetch<BackendPolicyDecision[]>(`/policy/decisions?limit=${limit}`, { signal });
  },

  async operatorEvaluate(payload: OperatorEvaluatePolicyPayload): Promise<BackendPolicyDecision> {
    return apiFetch<BackendPolicyDecision>('/policy/operator-evaluate', {
      method: 'POST',
      body: payload,
    });
  },
};
