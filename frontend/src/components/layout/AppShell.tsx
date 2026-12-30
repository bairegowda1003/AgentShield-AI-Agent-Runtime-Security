import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Activity, Bot, FileCheck2, LayoutGrid, ShieldAlert } from 'lucide-react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Topbar } from '@/components/layout/Topbar';
import { GlobalSearchModal } from '@/components/dialogs/GlobalSearchModal';
import { SettingsModal } from '@/components/dialogs/SettingsModal';
import { ErrorState, TableSkeleton } from '@/components/feedback/StateViews';
import { useAppState } from '@/contexts/AppStateContext';

export const AppShell: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const location = useLocation();
  const { dataMode, isHydrating, hydrationError, retryHydration } = useAppState();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="app-shell">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="main-wrapper">
        <Topbar
          onOpenMobileNav={() => setMobileOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main className="page-viewport" id="main-content">
          {dataMode === 'api' && hydrationError && (
            <div className="card" style={{ marginBottom: 16 }}>
              <ErrorState
                title="FastAPI Control Plane Disconnected"
                description={`${hydrationError} Verify http://127.0.0.1:8000 is running and retry.`}
                onRetry={retryHydration}
              />
            </div>
          )}
          {dataMode === 'api' && isHydrating ? (
            <div className="card">
              <TableSkeleton rows={6} />
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={location.pathname}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
              >
                <Outlet />
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* Responsive Mobile Bottom Quick Navigation */}
      <nav className="mobile-bottom-nav" aria-label="Mobile quick navigation">
        <NavLink
          to="/dashboard"
          className={({ isActive }) => `mobile-bottom-item ${isActive ? 'active' : ''}`}
        >
          <Activity size={18} />
          <span>Command</span>
        </NavLink>
        <NavLink
          to="/agents"
          className={({ isActive }) => `mobile-bottom-item ${isActive ? 'active' : ''}`}
        >
          <Bot size={18} />
          <span>Agents</span>
        </NavLink>
        <NavLink
          to="/policies"
          className={({ isActive }) => `mobile-bottom-item ${isActive ? 'active' : ''}`}
        >
          <FileCheck2 size={18} />
          <span>Policies</span>
        </NavLink>
        <NavLink
          to="/threats"
          className={({ isActive }) => `mobile-bottom-item ${isActive ? 'active' : ''}`}
        >
          <ShieldAlert size={18} />
          <span>Threats</span>
        </NavLink>
        <button
          type="button"
          className="mobile-bottom-item"
          onClick={() => setMobileOpen(true)}
          aria-label="Open all workspaces menu"
        >
          <LayoutGrid size={18} />
          <span>Workspaces</span>
        </button>
      </nav>

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
};
