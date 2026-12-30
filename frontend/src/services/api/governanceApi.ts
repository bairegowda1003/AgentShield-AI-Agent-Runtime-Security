import type {
  BackendApprovalRequest,
  BackendAuditEvent,
  BackendAuditVerification,
} from '@/types/backend';
import { apiFetch } from './client';

export const governanceApi = {
  async listApprovals(limit = 100, signal?: AbortSignal): Promise<BackendApprovalRequest[]> {
    return apiFetch<BackendApprovalRequest[]>(`/approvals?limit=${limit}`, { signal });
  },

  async approveRequest(approvalId: string, reason: string): Promise<BackendApprovalRequest> {
    return apiFetch<BackendApprovalRequest>(
      `/approvals/${encodeURIComponent(approvalId)}/approve`,
      {
        method: 'POST',
        body: { reason },
      }
    );
  },

  async denyRequest(approvalId: string, reason: string): Promise<BackendApprovalRequest> {
    return apiFetch<BackendApprovalRequest>(
      `/approvals/${encodeURIComponent(approvalId)}/deny`,
      {
        method: 'POST',
        body: { reason },
      }
    );
  },

  async cancelRequest(approvalId: string, reason: string): Promise<BackendApprovalRequest> {
    return apiFetch<BackendApprovalRequest>(
      `/approvals/${encodeURIComponent(approvalId)}/cancel`,
      {
        method: 'POST',
        body: { reason },
      }
    );
  },

  async listAuditEvents(limit = 150, signal?: AbortSignal): Promise<BackendAuditEvent[]> {
    return apiFetch<BackendAuditEvent[]>(`/audit/events?limit=${limit}`, { signal });
  },

  async verifyAuditChain(signal?: AbortSignal): Promise<BackendAuditVerification> {
    return apiFetch<BackendAuditVerification>('/audit/verify', { signal });
  },
};
