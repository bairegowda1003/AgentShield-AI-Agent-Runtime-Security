/**
 * Typed HTTP client prepared for future Python FastAPI backend integration.
 * Set VITE_DATA_MODE=api and VITE_API_BASE_URL=/api/v1 when the FastAPI service is running.
 */

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export const DATA_MODE: 'demo' | 'api' =
  import.meta.env.VITE_DATA_MODE === 'api' ? 'api' : 'demo';

export const API_BASE_URL: string =
  import.meta.env.VITE_API_BASE_URL || '/api/v1';

export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new ApiError(`AgentShield API returned HTTP ${response.status}`, response.status);
  }

  return (await response.json()) as T;
}
