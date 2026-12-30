import React from 'react';
import type {
  AgentIdentityStatus,
  AgentStatus,
  ApprovalStatus,
  DecisionType,
  IntegrationConnectionStatus,
  SeverityLevel,
  TestRunStatus,
  ThreatTriageStatus,
} from '@/types/domain';
import { DATA_MODE } from '@/services/api/client';

type BadgeVariant = 'success' | 'warning' | 'critical' | 'info' | 'neutral' | 'cyan';

export const StatusBadge: React.FC<{
  variant: BadgeVariant;
  children: React.ReactNode;
  dot?: boolean;
}> = ({ variant, children, dot = false }) => {
  return (
    <span className={`badge badge-${variant}`}>
      {dot && (
        <span
          className="status-dot"
          style={{ backgroundColor: 'currentColor', width: 6, height: 6 }}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
};

export function DecisionBadge({ decision }: { decision: DecisionType }) {
  const variant: BadgeVariant =
    decision === 'ALLOW' ? 'success' : decision === 'BLOCK' ? 'critical' : 'warning';
  return (
    <StatusBadge variant={variant} dot>
      {decision}
    </StatusBadge>
  );
}

export function SeverityBadge({ severity }: { severity: SeverityLevel }) {
  const variant: BadgeVariant =
    severity === 'CRITICAL'
      ? 'critical'
      : severity === 'HIGH'
        ? 'warning'
        : severity === 'MEDIUM'
          ? 'info'
          : 'neutral';
  return <StatusBadge variant={variant}>{severity}</StatusBadge>;
}

export function AgentStatusBadge({ status }: { status: AgentStatus }) {
  if (status === 'ACTIVE') {
    return (
      <StatusBadge variant="success" dot>
        ACTIVE
      </StatusBadge>
    );
  }
  if (status === 'SUSPENDED') {
    return (
      <StatusBadge variant="critical" dot>
        SUSPENDED
      </StatusBadge>
    );
  }
  if (status === 'REVOKED') {
    return (
      <StatusBadge variant="critical" dot>
        REVOKED
      </StatusBadge>
    );
  }
  if (status === 'PENDING_VERIFICATION') {
    return (
      <StatusBadge variant="warning" dot>
        PENDING VERIFICATION
      </StatusBadge>
    );
  }
  return <StatusBadge variant="neutral">INACTIVE</StatusBadge>;
}

export function IdentityStatusBadge({ status, isDemo }: { status: AgentIdentityStatus; isDemo?: boolean }) {
  const showDemo = isDemo ?? DATA_MODE === 'demo';
  if (status === 'VERIFIED') {
    return (
      <StatusBadge variant="success" dot>
        {showDemo ? 'VERIFIED (DEMO)' : 'VERIFIED'}
      </StatusBadge>
    );
  }
  if (status === 'PENDING') {
    return (
      <StatusBadge variant="warning" dot>
        PENDING
      </StatusBadge>
    );
  }
  return (
    <StatusBadge variant="critical" dot>
      UNVERIFIED
    </StatusBadge>
  );
}

export function ThreatStatusBadge({ status }: { status: ThreatTriageStatus }) {
  const map: Record<ThreatTriageStatus, BadgeVariant> = {
    OPEN: 'critical',
    INVESTIGATING: 'warning',
    RESOLVED: 'success',
    CONTAINED: 'success',
    DISMISSED: 'neutral',
  };
  return <StatusBadge variant={map[status]}>{status}</StatusBadge>;
}

export function ApprovalStatusBadge({ status }: { status: ApprovalStatus }) {
  const map: Record<ApprovalStatus, BadgeVariant> = {
    PENDING: 'warning',
    APPROVED: 'success',
    REJECTED: 'critical',
    EXPIRED: 'neutral',
  };
  return (
    <StatusBadge variant={map[status]} dot={status === 'PENDING'}>
      {status}
    </StatusBadge>
  );
}

export function IntegrationStatusBadge({ status }: { status: IntegrationConnectionStatus }) {
  const demoSuffix = DATA_MODE === 'demo' ? ' (DEMO)' : '';
  const map: Record<
    IntegrationConnectionStatus,
    { variant: BadgeVariant; label: string; dot?: boolean }
  > = {
    CONNECTED: { variant: 'success', label: `CONNECTED${demoSuffix}`, dot: true },
    CONFIGURED_LOCAL: { variant: 'cyan', label: DATA_MODE === 'demo' ? 'DEMO READY' : 'CONFIGURED', dot: true },
    DEGRADED: { variant: 'warning', label: 'DEGRADED', dot: true },
    DISCONNECTED: { variant: 'critical', label: 'DISCONNECTED' },
    DISCONNECTED_DEMO: { variant: 'neutral', label: 'DISCONNECTED' },
    UNREACHABLE: { variant: 'critical', label: 'DISCONNECTED' },
    NOT_CONFIGURED: { variant: 'warning', label: 'NOT CONFIGURED' },
    UNKNOWN: { variant: 'neutral', label: 'UNKNOWN' },
  };
  const item = map[status];
  return (
    <StatusBadge variant={item.variant} dot={item.dot}>
      {item.label}
    </StatusBadge>
  );
}

export function TestStatusBadge({ status }: { status: TestRunStatus }) {
  const map: Record<TestRunStatus, BadgeVariant> = {
    IDLE: 'neutral',
    NOT_RUN: 'neutral',
    RUNNING: 'cyan',
    PASS: 'success',
    FAIL: 'critical',
    UNKNOWN: 'warning',
  };
  const label = status === 'NOT_RUN' ? 'NOT RUN' : status;
  return (
    <StatusBadge variant={map[status]} dot={status === 'RUNNING'}>
      {label}
    </StatusBadge>
  );
}
