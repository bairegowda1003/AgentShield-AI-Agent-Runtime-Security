/**
 * Centralized FastAPI HTTP client for AgentShield.
 * - Uses VITE_API_BASE_URL (default http://127.0.0.1:8000/api/v1).
 * - Uses sessionStorage + in-memory JWT storage (cleared on close/logout/401).
 * - Never stores passwords, private keys, bootstrap tokens, or PEP tokens.
 */

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
  skipAuth?: boolean;
  skipUnauthorizedHook?: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly detail: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

export const DATA_MODE: 'demo' | 'api' =
  import.meta.env.VITE_DATA_MODE === 'demo' ? 'demo' : 'api';

export const API_BASE_URL: string =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ||
  'http://127.0.0.1:8000/api/v1';

const SESSION_TOKEN_KEY = 'agentshield.operator_jwt';
let memoryToken: string | null = null;
let unauthorizedHandler: ((reason: string) => void) | null = null;

export function registerUnauthorizedHandler(handler: ((reason: string) => void) | null): void {
  unauthorizedHandler = handler;
}

export function getAuthToken(): string | null {
  if (memoryToken) return memoryToken;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    const stored = window.sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (stored) {
      memoryToken = stored;
      return stored;
    }
  }
  return null;
}

export function setAuthToken(token: string | null): void {
  memoryToken = token;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    if (token) {
      window.sessionStorage.setItem(SESSION_TOKEN_KEY, token);
    } else {
      window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
    }
  }
}

function parseErrorMessage(payload: unknown, fallbackStatus: number): string {
  if (payload && typeof payload === 'object') {
    const detail = (payload as { detail?: unknown }).detail;
    if (typeof detail === 'string' && detail.trim()) {
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string; loc?: Array<string | number> };
      const field = first?.loc?.slice(1).join('.') || 'request';
      return `${field}: ${first?.msg || 'Validation failed.'}`;
    }
  }
  return `AgentShield API returned HTTP ${fallbackStatus}`;
}

export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 12000;
  const timeoutController = new AbortController();
  const timeoutId = window.setTimeout(() => {
    timeoutController.abort(new DOMException('Request timed out', 'TimeoutError'));
  }, timeoutMs);

  let combinedSignal: AbortSignal = timeoutController.signal;
  if (options.signal) {
    if (options.signal.aborted) {
      window.clearTimeout(timeoutId);
      throw options.signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    const callerAbort = () => timeoutController.abort(options.signal?.reason);
    options.signal.addEventListener('abort', callerAbort, { once: true });
    combinedSignal = timeoutController.signal;
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (!options.skipAuth) {
    const token = getAuthToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: combinedSignal,
    });
  } catch (err: unknown) {
    window.clearTimeout(timeoutId);
    if (err instanceof DOMException && err.name === 'TimeoutError') {
      throw new ApiError('Request to AgentShield backend timed out.', 408);
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(
      `Cannot connect to AgentShield FastAPI backend at ${API_BASE_URL}. Verify the server is running.`,
      0
    );
  }
  window.clearTimeout(timeoutId);

  if (response.status === 204) {
    return undefined as T;
  }

  let parsedBody: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      parsedBody = JSON.parse(text);
    } catch {
      parsedBody = text;
    }
  }

  if (!response.ok) {
    const message = parseErrorMessage(parsedBody, response.status);
    if (
      response.status === 401 &&
      !options.skipAuth &&
      !options.skipUnauthorizedHook &&
      unauthorizedHandler
    ) {
      unauthorizedHandler(message);
    }
    throw new ApiError(message, response.status, parsedBody);
  }

  return parsedBody as T;
}
