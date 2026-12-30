import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { BackendOperator, OperatorRole } from '@/types/backend';
import { authApi } from '@/services/api/authApi';
import {
  DATA_MODE,
  getAuthToken,
  registerUnauthorizedHandler,
  setAuthToken,
} from '@/services/api/client';

interface AuthContextValue {
  dataMode: 'demo' | 'api';
  operator: BackendOperator | null;
  isAuthenticated: boolean;
  isAuthLoading: boolean;
  authError: string | null;
  sessionExpiredReason: string | null;
  canRead: boolean;
  canExecuteGateway: boolean;
  canAdminister: boolean;
  isSuperAdmin: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: (allSessions?: boolean) => Promise<void>;
  clearAuthNotices: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEMO_OPERATOR: BackendOperator = {
  id: 'opr-demo-architect',
  username: 'demo_architect',
  email: 'demo@agentshield.local',
  fullName: 'Baire Gowda (Demo Mode)',
  role: 'SUPER_ADMIN',
  isActive: true,
  lastLoginAt: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isApiMode = DATA_MODE === 'api';

  const [operator, setOperator] = useState<BackendOperator | null>(() =>
    isApiMode ? null : DEMO_OPERATOR
  );
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(isApiMode && Boolean(getAuthToken()));
  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionExpiredReason, setSessionExpiredReason] = useState<string | null>(null);

  const handleUnauthorized = useCallback(
    (reason: string) => {
      if (!isApiMode) return;
      setAuthToken(null);
      setOperator(null);
      setSessionExpiredReason(reason || 'Your session expired or was revoked. Please sign in again.');
    },
    [isApiMode]
  );

  useEffect(() => {
    registerUnauthorizedHandler(handleUnauthorized);
    return () => registerUnauthorizedHandler(null);
  }, [handleUnauthorized]);

  useEffect(() => {
    if (!isApiMode) return;
    const token = getAuthToken();
    if (!token) {
      setIsAuthLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsAuthLoading(true);
    void authApi
      .me(controller.signal)
      .then((op) => {
        setOperator(op);
        setSessionExpiredReason(null);
        setIsAuthLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setAuthToken(null);
        setOperator(null);
        setIsAuthLoading(false);
      });

    return () => controller.abort();
  }, [isApiMode]);

  const login = useCallback(async (username: string, password: string) => {
    setAuthError(null);
    setSessionExpiredReason(null);
    try {
      const tokenRes = await authApi.login(username.trim().toLowerCase(), password);
      setAuthToken(tokenRes.accessToken);
      setOperator(tokenRes.operator);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Operator authentication failed.';
      setAuthError(msg);
      throw err;
    }
  }, []);

  const logout = useCallback(
    async (allSessions = false) => {
      if (isApiMode && getAuthToken()) {
        try {
          await authApi.logout(allSessions);
        } catch {
          // Always clear local session state even if network call fails
        }
      }
      setAuthToken(null);
      setOperator(isApiMode ? null : DEMO_OPERATOR);
      setAuthError(null);
      setSessionExpiredReason(null);
    },
    [isApiMode]
  );

  const clearAuthNotices = useCallback(() => {
    setAuthError(null);
    setSessionExpiredReason(null);
  }, []);

  const role: OperatorRole | null = operator?.role ?? null;
  const value = useMemo<AuthContextValue>(
    () => ({
      dataMode: DATA_MODE,
      operator,
      isAuthenticated: isApiMode ? Boolean(operator) : true,
      isAuthLoading,
      authError,
      sessionExpiredReason,
      canRead: Boolean(role),
      canExecuteGateway:
        role === 'SUPER_ADMIN' || role === 'SECURITY_ADMIN' || role === 'SECURITY_ANALYST',
      canAdminister: role === 'SUPER_ADMIN' || role === 'SECURITY_ADMIN',
      isSuperAdmin: role === 'SUPER_ADMIN',
      login,
      logout,
      clearAuthNotices,
    }),
    [
      isApiMode,
      operator,
      isAuthLoading,
      authError,
      sessionExpiredReason,
      role,
      login,
      logout,
      clearAuthNotices,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
