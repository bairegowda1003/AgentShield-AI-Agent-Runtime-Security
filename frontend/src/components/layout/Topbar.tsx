import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Layers,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  Sun,
  User,
} from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { useAppState, type EnvironmentProfile } from '@/contexts/AppStateContext';
import { useAuth } from '@/contexts/AuthContext';
import { WORKSPACE_ROUTES } from '@/components/navigation/workspaceMeta';
import { SeverityBadge } from '@/components/badges/StatusBadge';
import { formatShortTime } from '@/utils/hash';

interface TopbarProps {
  onOpenMobileNav: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
}

export const Topbar: React.FC<TopbarProps> = ({
  onOpenMobileNav,
  onOpenSearch,
  onOpenSettings,
}) => {
  const { theme, toggleTheme } = useTheme();
  const {
    environment,
    setEnvironment,
    notifications,
    markAllNotificationsRead,
    markNotificationRead,
    backendConnected,
    dataMode,
  } = useAppState();
  const { operator, logout } = useAuth();

  const location = useLocation();
  const navigate = useNavigate();

  const [envOpen, setEnvOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const envRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const activeRoute =
    WORKSPACE_ROUTES.find((r) => location.pathname.startsWith(r.path)) ?? WORKSPACE_ROUTES[0];
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (envOpen && !envRef.current?.contains(target)) setEnvOpen(false);
      if (notifOpen && !notifRef.current?.contains(target)) setNotifOpen(false);
      if (profileOpen && !profileRef.current?.contains(target)) setProfileOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [envOpen, notifOpen, profileOpen]);

  const envOptions: { value: EnvironmentProfile; note: string }[] = [
    { value: 'FastAPI Control Plane (Live)', note: 'Connected FastAPI + SQLite runtime security control plane' },
    { value: 'Sandbox Demo', note: 'Frontend offline simulated mode (VITE_DATA_MODE=demo)' },
  ];

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
        >
          <Menu size={18} />
        </button>

        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.25 }}>
          <nav className="breadcrumb" aria-label="Workspace breadcrumb" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
            <Link
              to="/welcome"
              className="breadcrumb-root"
              aria-label="Go to AgentShield home"
            >
              AgentShield
            </Link>
            <ChevronRight size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            <span
              style={{
                color: 'var(--text-primary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {activeRoute.label}
            </span>
          </nav>
          <span
            style={{
              fontSize: '0.72rem',
              color: 'var(--text-secondary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {activeRoute.description}
          </span>
        </div>
      </div>

      <div className="topbar-right">
        <button
          type="button"
          className="global-search-trigger"
          onClick={onOpenSearch}
          aria-label="Search workspaces, agents, policies, and threats"
        >
          <Search size={15} />
          <span className="search-label">Search platform...</span>
          <kbd className="global-search-kbd">Ctrl+K</kbd>
        </button>

        <div className="popover-anchor" ref={envRef}>
          <button
            type="button"
            className="topbar-select-btn"
            aria-expanded={envOpen}
            aria-label="Select environment profile"
            onClick={() => {
              setEnvOpen((v) => !v);
              setNotifOpen(false);
              setProfileOpen(false);
            }}
          >
            <Layers size={15} style={{ color: 'var(--accent-primary)' }} />
            <span className="env-text">{environment}</span>
            <ChevronDown size={13} style={{ color: 'var(--text-muted)' }} />
          </button>

          <AnimatePresence>
            {envOpen && (
              <motion.div
                className="topbar-popover"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.14 }}
              >
                <div className="popover-header">
                  <span>Environment Profile</span>
                </div>
                <div style={{ padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {envOptions.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setEnvironment(opt.value);
                        setEnvOpen(false);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '9px 10px',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid transparent',
                        background:
                          environment === opt.value
                            ? 'var(--accent-primary-dim)'
                            : 'transparent',
                        textAlign: 'left',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>{opt.value}</div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                          {opt.note}
                        </div>
                      </div>
                      {environment === opt.value && (
                        <Check size={15} style={{ color: 'var(--accent-primary)', marginTop: 2 }} />
                      )}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: 4 }}
                    onClick={() => {
                      setEnvOpen(false);
                      navigate('/integrations');
                    }}
                  >
                    Open Integrations &amp; Environment
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="popover-anchor" ref={notifRef}>
          <button
            type="button"
            className="topbar-icon-btn"
            aria-label="Notification center"
            aria-expanded={notifOpen}
            onClick={() => {
              setNotifOpen((v) => !v);
              setEnvOpen(false);
              setProfileOpen(false);
            }}
          >
            <Bell size={16} />
            {unreadCount > 0 && <span className="notif-count-badge">{unreadCount}</span>}
          </button>

          <AnimatePresence>
            {notifOpen && (
              <motion.div
                className="topbar-popover"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.14 }}
              >
                <div className="popover-header">
                  <span>Security Alerts ({unreadCount} unread)</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={markAllNotificationsRead}
                  >
                    Mark all read
                  </button>
                </div>
                <div className="popover-body">
                  {notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        markNotificationRead(n.id);
                        setNotifOpen(false);
                        navigate(n.route);
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 5,
                        padding: '11px 14px',
                        border: 0,
                        borderBottom: '1px solid var(--border-subtle)',
                        background: n.read ? 'transparent' : 'var(--bg-surface-secondary)',
                        textAlign: 'left',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          width: '100%',
                        }}
                      >
                        <SeverityBadge severity={n.severity} />
                        <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          {formatShortTime(n.timestamp)}
                        </span>
                      </div>
                      <div style={{ fontWeight: 600, fontSize: '0.83rem' }}>{n.title}</div>
                      <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
                        {n.message}
                      </div>
                    </button>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <button
          type="button"
          className="topbar-icon-btn"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        <div className="popover-anchor" ref={profileRef}>
          <button
            type="button"
            className="topbar-icon-btn"
            aria-label="User profile menu"
            aria-expanded={profileOpen}
            onClick={() => {
              setProfileOpen((v) => !v);
              setEnvOpen(false);
              setNotifOpen(false);
            }}
          >
            <User size={16} />
          </button>

          <AnimatePresence>
            {profileOpen && (
              <motion.div
                className="topbar-popover"
                style={{ width: 250 }}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.14 }}
              >
                <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                    {operator?.fullName || operator?.username || 'Operator'}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    Role: {operator?.role || 'AUDITOR'} ·{' '}
                    {dataMode === 'api'
                      ? backendConnected
                        ? 'Live Session'
                        : 'Backend Offline'
                      : 'Demo Session'}
                  </div>
                </div>
                <div style={{ padding: 6, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setProfileOpen(false);
                      navigate('/welcome');
                    }}
                  >
                    <Compass size={15} /> Revisit Platform Intro
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setProfileOpen(false);
                      onOpenSettings();
                    }}
                  >
                    <Settings size={15} /> Workspace Settings
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setProfileOpen(false);
                      navigate('/integrations');
                    }}
                  >
                    <Layers size={15} /> Environment Status
                  </button>
                  {dataMode === 'api' && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ justifyContent: 'flex-start', color: 'var(--status-critical)' }}
                      onClick={() => {
                        setProfileOpen(false);
                        void logout(false).then(() => navigate('/login'));
                      }}
                    >
                      <LogOut size={15} /> Sign Out
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
};
