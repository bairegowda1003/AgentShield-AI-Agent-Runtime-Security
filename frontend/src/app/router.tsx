import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { CommandCenterPage } from '@/workspaces/command-center/CommandCenterPage';
import { WelcomePage } from '@/workspaces/welcome/WelcomePage';
import { HowItWorksPage } from '@/workspaces/welcome/HowItWorksPage';
import { LoginPage } from '@/workspaces/auth/LoginPage';
import { TableSkeleton } from '@/components/feedback/StateViews';
import { useAuth } from '@/contexts/AuthContext';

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

function ProtectedRoute({ children }: { children: React.ReactElement }) {
  const { dataMode, isAuthenticated, isAuthLoading } = useAuth();
  const location = useLocation();

  if (dataMode === 'demo') {
    return children;
  }

  if (isAuthLoading) {
    return (
      <div style={{ padding: 24 }}>
        <WorkspaceFallback />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return children;
}

export const AppRouter: React.FC = () => {
  return (
    <Routes>
      <Route path="/" element={<WelcomePage />} />
      <Route path="/welcome" element={<WelcomePage />} />
      <Route path="/how-it-works" element={<HowItWorksPage />} />
      <Route path="/login" element={<LoginPage />} />

      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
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
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};
