import type { BackendDatabaseHealthResponse, BackendHealthResponse } from '@/types/backend';
import { apiFetch } from './client';

export const healthApi = {
  async getHealth(signal?: AbortSignal): Promise<BackendHealthResponse> {
    return apiFetch<BackendHealthResponse>('/health', {
      signal,
      skipAuth: true,
      skipUnauthorizedHook: true,
      timeoutMs: 6000,
    });
  },

  async getDatabaseHealth(signal?: AbortSignal): Promise<BackendDatabaseHealthResponse> {
    return apiFetch<BackendDatabaseHealthResponse>('/health/database', {
      signal,
      skipAuth: true,
      skipUnauthorizedHook: true,
      timeoutMs: 6000,
    });
  },
};
