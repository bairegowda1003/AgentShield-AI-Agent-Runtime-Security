import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Activity,
  Bot,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  FlaskConical,
  HelpCircle,
  Network,
  PlugZap,
  Scale,
  Settings,
  ShieldAlert,
} from 'lucide-react';
import { motion } from 'motion/react';
import { AgentShieldLogo } from '@/components/navigation/AgentShieldLogo';
import { WORKSPACE_ROUTES } from '@/components/navigation/workspaceMeta';
import { useAppState } from '@/contexts/AppStateContext';
import { useAuth } from '@/contexts/AuthContext';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenSettings: () => void;
}

function WorkspaceIcon({ path }: { path: string }) {
  switch (path) {
    case '/dashboard':
      return <Activity size={18} />;
    case '/agents':
      return <Bot size={18} />;
    case '/policies':
      return <FileCheck2 size={18} />;
    case '/threats':
      return <ShieldAlert size={18} />;
    case '/architecture':
      return <Network size={18} />;
    case '/governance':
      return <Scale size={18} />;
    case '/verification':
      return <FlaskConical size={18} />;
    default:
      return <PlugZap size={18} />;
  }
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onOpenSettings,
}) => {
  const { environment, approvals, threats, backendConnected, systemHealth } = useAppState();
  const { operator, dataMode } = useAuth();
  const pendingCount = approvals.filter((a) => a.status === 'PENDING').length;
  const openThreatsCount = threats.filter((t) => t.status === 'OPEN').length;
  const initials = (operator?.fullName || operator?.username || 'OP')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const operationsRoutes = WORKSPACE_ROUTES.filter((r) => r.group === 'OPERATIONS');
  const governanceRoutes = WORKSPACE_ROUTES.filter((r) => r.group === 'GOVERNANCE & LAB');

  const renderGroup = (title: string, items: typeof WORKSPACE_ROUTES) => (
    <div>
      <div className="nav-section-label">{title}</div>
      <div className="nav-list">
        {items.map((item) => {
          const badge =
            item.path === '/governance' && pendingCount > 0
              ? pendingCount
              : item.path === '/threats' && openThreatsCount > 0
                ? openThreatsCount
                : null;

          return (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={onCloseMobile}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active-indicator"
                      className="nav-item-indicator"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    />
                  )}
                  <WorkspaceIcon path={item.path} />
                  <span className="nav-item-text">{item.shortLabel}</span>
                  {badge !== null && <span className="nav-item-badge">{badge}</span>}
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      {mobileOpen && (
        <div className="sidebar-backdrop" onClick={onCloseMobile} aria-hidden="true" />
      )}
      <aside
        className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
        aria-label="Primary workspace navigation"
      >
        <div className="sidebar-brand">
          <Link
            to="/welcome"
            className="brand-link"
            aria-label="Go to AgentShield home"
            onClick={onCloseMobile}
          >
            <AgentShieldLogo size={32} />
            <div className="brand-text">
              <span className="brand-name">AgentShield</span>
              <span className="brand-subtitle">AI Agent Security Platform</span>
            </div>
          </Link>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>

        <nav className="sidebar-nav">
          {renderGroup('Security Operations', operationsRoutes)}
          {renderGroup('Governance & Lab', governanceRoutes)}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-footer-btn"
            onClick={() => {
              onCloseMobile();
              onOpenSettings();
            }}
            title={collapsed ? 'Settings' : undefined}
          >
            <Settings size={17} />
            <span>Settings</span>
          </button>
          <NavLink
            to="/how-it-works"
            onClick={onCloseMobile}
            className="sidebar-footer-btn"
            title={collapsed ? 'Help & Workflow' : undefined}
          >
            <HelpCircle size={17} />
            <span>Help</span>
          </NavLink>

          <div
            className="sidebar-env-card"
            style={{ margin: '4px 0 2px' }}
            title={`Environment: ${environment} (${systemHealth?.environment?.toUpperCase() || 'DEVELOPMENT'})`}
          >
            <span
              className={`env-dot ${backendConnected ? 'status-dot-live' : ''}`}
              style={{ backgroundColor: backendConnected ? undefined : 'var(--status-critical)' }}
              aria-hidden="true"
            />
            <div className="sidebar-env-info">
              <span className="sidebar-env-label">
                {dataMode === 'api'
                  ? backendConnected
                    ? `BACKEND: ${(systemHealth?.environment || 'DEV').toUpperCase()}`
                    : 'BACKEND DISCONNECTED'
                  : 'DEMO SANDBOX'}
              </span>
              <span className="sidebar-env-value">{environment}</span>
            </div>
          </div>

          <div className="sidebar-user-card">
            <span className="user-avatar" aria-hidden="true">
              {initials || 'OP'}
            </span>
            <div className="sidebar-user-meta">
              <span className="sidebar-user-name">
                {operator?.fullName || operator?.username || 'Operator'}
              </span>
              <span className="sidebar-user-role">
                {operator?.role || 'GUEST'}
              </span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
