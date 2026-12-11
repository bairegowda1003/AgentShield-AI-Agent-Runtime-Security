import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { CommandCenterPage } from '@/workspaces/command-center/CommandCenterPage';
import { TableSkeleton } from '@/components/feedback/StateViews';

const AgentIdentityPage = lazy(() =>
  import('@/workspaces/agent-identity/AgentIdentityPage').then((m) => ({
    default: m.AgentIdentityPage,
  }))
);
const PolicyStudioPage = lazy(() =>
  import('@/workspaces/policy-enforcement/PolicyStudioPage').then((m) => ({
    default: m.PolicyStudioPage,
  }))
);
const ThreatDetectionPage = lazy(() =>
  import('@/workspaces/threat-detection/ThreatDetectionPage').then((m) => ({
    default: m.ThreatDetectionPage,
  }))
);
const AgentArchitecturePage = lazy(() =>
  import('@/workspaces/agent-architecture/AgentArchitecturePage').then((m) => ({
    default: m.AgentArchitecturePage,
  }))
);
const GovernancePage = lazy(() =>
  import('@/workspaces/governance/GovernancePage').then((m) => ({
    default: m.GovernancePage,
  }))
);
const VerificationLabPage = lazy(() =>
  import('@/workspaces/verification/VerificationLabPage').then((m) => ({
    default: m.VerificationLabPage,
  }))
);
const IntegrationsPage = lazy(() =>
  import('@/workspaces/integrations/IntegrationsPage').then((m) => ({
    default: m.IntegrationsPage,
  }))
);

function WorkspaceFallback() {
  return (
    <div className="card">
      <div className="card-body">
        <TableSkeleton rows={6} />
      </div>
    </div>
  );
}

export const AppRouter: React.FC = () => {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<CommandCenterPage />} />
        <Route
          path="/agents"
          element={
            <Suspense fallback={<WorkspaceFallback />}>
              <AgentIdentityPage />
            </Suspense>
          }
        />
        <Route
          path="/policies"
          element={
            <Suspense fallback={<WorkspaceFallback />}>
              <PolicyStudioPage />
            </Suspense>
          }
        />
        <Route
          path="/threats"
          element={
            <Suspense fallback={<WorkspaceFallback />}>
              <ThreatDetectionPage />
            </Suspense>
          }
        />
        <Route
          path="/architecture"
          element={
            <Suspense fallback={<WorkspaceFallback />}>
              <AgentArchitecturePage />
            </Suspense>
          }
        />
        <Route
          path="/governance"
          element={
            <Suspense fallback={<WorkspaceFallback />}>
              <GovernancePage />
            </Suspense>
          }
        />
        <Route
          path="/verification"
          element={
            <Suspense fallback={<WorkspaceFallback />}>
              <VerificationLabPage />
            </Suspense>
          }
        />
        <Route
          path="/integrations"
          element={
            <Suspense fallback={<WorkspaceFallback />}>
              <IntegrationsPage />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  );
};
