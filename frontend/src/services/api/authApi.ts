import type {
  BackendOperator,
  BackendTokenResponse,
  OperatorRole,
} from '@/types/backend';
import { apiFetch } from './client';

export const authApi = {
  async login(username: string, password: string): Promise<BackendTokenResponse> {
    return apiFetch<BackendTokenResponse>('/auth/login', {
      method: 'POST',
      body: { username, password },
      skipAuth: true,
      skipUnauthorizedHook: true,
    });
  },

  async logout(allSessions = false): Promise<void> {
    await apiFetch<void>('/auth/logout', {
      method: 'POST',
      body: { allSessions },
      skipUnauthorizedHook: true,
    });
  },

  async me(signal?: AbortSignal): Promise<BackendOperator> {
    return apiFetch<BackendOperator>('/auth/me', { signal });
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await apiFetch<void>('/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
  },

  async listOperators(signal?: AbortSignal): Promise<BackendOperator[]> {
    return apiFetch<BackendOperator[]>('/operators', { signal });
  },

  async createOperator(payload: {
    username: string;
    email: string;
    fullName: string;
    password: string;
    role: OperatorRole;
  }): Promise<BackendOperator> {
    return apiFetch<BackendOperator>('/operators', {
      method: 'POST',
      body: payload,
    });
  },
};
