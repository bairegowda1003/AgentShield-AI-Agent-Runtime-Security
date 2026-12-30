import type {
  BackendGatewayEvent,
  BackendMonitoringIntegrations,
  BackendRuntimeMetrics,
  BackendThreatSummary,
  BackendToolExecutionRecord,
} from '@/types/backend';
import { apiFetch } from './client';

export const monitoringApi = {
  async getRuntimeMetrics(signal?: AbortSignal): Promise<BackendRuntimeMetrics> {
    return apiFetch<BackendRuntimeMetrics>('/monitoring/metrics', { signal });
  },

  async listGatewayEvents(limit = 100, signal?: AbortSignal): Promise<BackendGatewayEvent[]> {
    return apiFetch<BackendGatewayEvent[]>(`/monitoring/events?limit=${limit}`, { signal });
  },

  async getThreatSummary(limit = 100, signal?: AbortSignal): Promise<BackendThreatSummary> {
    return apiFetch<BackendThreatSummary>(`/monitoring/threats?limit=${limit}`, { signal });
  },

  async listToolExecutions(limit = 100, signal?: AbortSignal): Promise<BackendToolExecutionRecord[]> {
    return apiFetch<BackendToolExecutionRecord[]>(`/monitoring/executions?limit=${limit}`, {
      signal,
    });
  },

  async getIntegrationsStatus(signal?: AbortSignal): Promise<BackendMonitoringIntegrations> {
    return apiFetch<BackendMonitoringIntegrations>('/monitoring/integrations', { signal });
  },
};
