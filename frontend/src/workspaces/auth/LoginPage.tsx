import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  LogIn,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { AgentShieldLogo } from '@/components/navigation/AgentShieldLogo';
import { useAuth } from '@/contexts/AuthContext';
import { healthApi } from '@/services/api/healthApi';
import { API_BASE_URL } from '@/services/api/client';

export const LoginPage: React.FC = () => {
  const { isAuthenticated, isAuthLoading, authError, sessionExpiredReason, login, clearAuthNotices } =
    useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/dashboard';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [backendStatus, setBackendStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [backendInfo, setBackendInfo] = useState<string>('');

  useEffect(() => {
    if (isAuthenticated && !isAuthLoading) {
      void navigate(redirectTo, { replace: true });
    }
  }, [isAuthenticated, isAuthLoading, navigate, redirectTo]);

  useEffect(() => {
    const controller = new AbortController();
    void healthApi
      .getHealth(controller.signal)
      .then((res) => {
        setBackendStatus('online');
        setBackendInfo(`${res.service} (${res.environment})`);
      })
      .catch(() => {
        setBackendStatus('offline');
        setBackendInfo(`Unreachable at ${API_BASE_URL}`);
      });
    return () => controller.abort();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setSubmitting(true);
    try {
      await login(username, password);
      void navigate(redirectTo, { replace: true });
    } catch {
      // Error surfaced via authError in context
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-main)',
        color: 'var(--text-primary)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        padding: '24px 16px',
      }}
    >
      <div style={{ width: '100%', maxWidth: 440, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Link to="/welcome" className="btn btn-ghost btn-sm" style={{ gap: 6 }}>
            <ArrowLeft size={15} /> Back to Welcome
          </Link>
          <span
            className="status-pill"
            style={{
              fontSize: '0.73rem',
              borderColor:
                backendStatus === 'online'
                  ? 'var(--status-success-border)'
                  : backendStatus === 'offline'
                    ? 'var(--status-critical-border)'
                    : 'var(--border-subtle)',
            }}
          >
            {backendStatus === 'online' ? (
              <CheckCircle2 size={13} style={{ color: 'var(--status-success)' }} />
            ) : (
              <Server size={13} style={{ color: backendStatus === 'offline' ? 'var(--status-critical)' : 'var(--text-muted)' }} />
            )}
            {backendStatus === 'checking'
              ? 'Checking backend...'
              : backendStatus === 'online'
                ? 'Backend Online'
                : 'Backend Offline'}
          </span>
        </div>

        <div className="card" style={{ borderColor: 'var(--border-strong)' }}>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <AgentShieldLogo size={38} />
              <div>
                <h1 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>
                  Operator Security Console
                </h1>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0 }}>
                  Sign in with your AgentShield control plane account
                </p>
              </div>
            </div>

            {sessionExpiredReason && (
              <div
                role="alert"
                style={{
                  display: 'flex',
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--status-warning-bg)',
                  border: '1px solid var(--status-warning-border)',
                  fontSize: '0.8rem',
                }}
              >
                <AlertTriangle size={16} style={{ color: 'var(--status-warning)', flexShrink: 0, marginTop: 1 }} />
                <span>{sessionExpiredReason}</span>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                style={{
                  display: 'flex',
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--status-critical-bg)',
                  border: '1px solid var(--status-critical-border)',
                  fontSize: '0.8rem',
                  color: 'var(--text-primary)',
                }}
              >
                <Lock size={16} style={{ color: 'var(--status-critical)', flexShrink: 0, marginTop: 1 }} />
                <span>{authError}</span>
              </div>
            )}

            {backendStatus === 'offline' && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-surface-secondary)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.78rem',
                  color: 'var(--text-secondary)',
                }}
              >
                FastAPI server unreachable at <code className="mono">{API_BASE_URL}</code>. Start Uvicorn on port <code className="mono">8000</code> before signing in.
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-field">
                <label className="form-label" htmlFor="op-username">
                  Operator Username
                </label>
                <input
                  id="op-username"
                  className="input"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (authError) clearAuthNotices();
                  }}
                  placeholder="secadmin"
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="op-password">
                  Password
                </label>
                <input
                  id="op-password"
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (authError) clearAuthNotices();
                  }}
                  placeholder="Enter operator password"
                  required
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting || backendStatus === 'offline'}
                style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}
              >
                <LogIn size={16} />
                {submitting ? 'Authenticating...' : 'Enter Security Console'}
              </button>
            </form>

            <div
              style={{
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: 12,
                fontSize: '0.75rem',
                color: 'var(--text-secondary)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, color: 'var(--text-primary)' }}>
                <ShieldCheck size={14} style={{ color: 'var(--accent-primary)' }} />
                RBAC Roles Enforced Server-Side
              </div>
              <span>
                Supports <code className="mono">SUPER_ADMIN</code>, <code className="mono">SECURITY_ADMIN</code>,{' '}
                <code className="mono">SECURITY_ANALYST</code>, and <code className="mono">AUDITOR</code>. First-time setup requires running{' '}
                <code className="mono">python -m app.cli bootstrap-admin</code> on the backend.
              </span>
              {backendInfo && (
                <span className="mono" style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                  Target: {backendInfo}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
