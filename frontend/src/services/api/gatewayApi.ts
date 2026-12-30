import type {
  BackendGatewayExecuteRequest,
  BackendGatewayExecuteResponse,
  BackendRegisteredTool,
} from '@/types/backend';
import { apiFetch } from './client';

export const gatewayApi = {
  async listRegisteredTools(signal?: AbortSignal): Promise<BackendRegisteredTool[]> {
    return apiFetch<BackendRegisteredTool[]>('/tools', { signal });
  },

  async updateRegisteredToolStatus(
    toolId: string,
    isActive: boolean,
    reason?: string
  ): Promise<BackendRegisteredTool> {
    return apiFetch<BackendRegisteredTool>(`/tools/${encodeURIComponent(toolId)}/status`, {
      method: 'PATCH',
      body: { isActive, ...(reason ? { reason } : {}) },
    });
  },

  async operatorExecuteGateway(
    payload: BackendGatewayExecuteRequest
  ): Promise<BackendGatewayExecuteResponse> {
    return apiFetch<BackendGatewayExecuteResponse>('/gateway/operator-execute', {
      method: 'POST',
      body: payload,
    });
  },
};
