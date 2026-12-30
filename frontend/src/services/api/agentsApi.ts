import type {
  BackendAgent,
  BackendAgentDetail,
  BackendAgentToolGovernanceItem,
  BackendChallengeResponse,
  BackendToolAuthorization,
} from '@/types/backend';
import { apiFetch } from './client';

export interface RegisterBackendAgentPayload {
  name: string;
  slug: string;
  purpose: string;
  owner: string;
  department: string;
  modelProvider: string;
  modelName: string;
  verificationMethod: 'ED25519_KEY';
  publicKeyPem: string;
  endpoint?: string;
  assignedTools: string[];
  requestedPermissions: string[];
  permissionsSummary: string;
  riskTier: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
}

export const agentsApi = {
  async listAgents(signal?: AbortSignal): Promise<BackendAgent[]> {
    return apiFetch<BackendAgent[]>('/agents', { signal });
  },

  async getAgentDetail(agentId: string, signal?: AbortSignal): Promise<BackendAgentDetail> {
    return apiFetch<BackendAgentDetail>(`/agents/${encodeURIComponent(agentId)}`, { signal });
  },

  async registerAgent(payload: RegisterBackendAgentPayload): Promise<BackendAgent> {
    return apiFetch<BackendAgent>('/agents', {
      method: 'POST',
      body: payload,
    });
  },

  async updateAgent(
    agentId: string,
    payload: Partial<
      Omit<
        RegisterBackendAgentPayload,
        'slug' | 'verificationMethod' | 'publicKeyPem'
      >
    >
  ): Promise<BackendAgent> {
    return apiFetch<BackendAgent>(`/agents/${encodeURIComponent(agentId)}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  async issueChallenge(
    agentId: string,
    purpose: 'VERIFY_IDENTITY' | 'KEY_ROTATION' = 'VERIFY_IDENTITY'
  ): Promise<BackendChallengeResponse> {
    return apiFetch<BackendChallengeResponse>(`/agents/${encodeURIComponent(agentId)}/challenge`, {
      method: 'POST',
      body: { purpose },
    });
  },

  async verifyChallenge(
    agentId: string,
    payload: { challengeId: string; challenge: string; signature: string }
  ): Promise<BackendAgent> {
    return apiFetch<BackendAgent>(`/agents/${encodeURIComponent(agentId)}/verify`, {
      method: 'POST',
      body: payload,
    });
  },

  async suspendAgent(agentId: string, reason: string): Promise<BackendAgent> {
    return apiFetch<BackendAgent>(`/agents/${encodeURIComponent(agentId)}/suspend`, {
      method: 'POST',
      body: { reason },
    });
  },

  async activateAgent(agentId: string, reason: string): Promise<BackendAgent> {
    return apiFetch<BackendAgent>(`/agents/${encodeURIComponent(agentId)}/activate`, {
      method: 'POST',
      body: { reason },
    });
  },

  async revokeAgent(agentId: string, reason: string): Promise<BackendAgent> {
    return apiFetch<BackendAgent>(`/agents/${encodeURIComponent(agentId)}/revoke`, {
      method: 'POST',
      body: { reason },
    });
  },

  async listAgentTools(
    agentId: string,
    signal?: AbortSignal
  ): Promise<BackendAgentToolGovernanceItem[]> {
    return apiFetch<BackendAgentToolGovernanceItem[]>(
      `/agents/${encodeURIComponent(agentId)}/tools`,
      { signal }
    );
  },

  async authorizeAgentTool(
    agentId: string,
    toolId: string,
    permissionScopes: string[],
    expiresAt?: string
  ): Promise<BackendToolAuthorization> {
    return apiFetch<BackendToolAuthorization>(
      `/agents/${encodeURIComponent(agentId)}/tools/${encodeURIComponent(toolId)}/authorize`,
      {
        method: 'POST',
        body: { permissionScopes, ...(expiresAt ? { expiresAt } : {}) },
      }
    );
  },

  async revokeAgentTool(
    agentId: string,
    toolId: string,
    reason: string
  ): Promise<BackendToolAuthorization> {
    return apiFetch<BackendToolAuthorization>(
      `/agents/${encodeURIComponent(agentId)}/tools/${encodeURIComponent(toolId)}/revoke`,
      {
        method: 'POST',
        body: { reason },
      }
    );
  },
};
