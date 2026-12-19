import type { SyncRequest, SyncResponse } from '@habit/core';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Gabungkan alamat server dan path; '' berarti origin yang sama (versi web). */
export function apiUrl(server: string, path: string) {
  return `${server.replace(/\/+$/, '')}${path}`;
}

async function request<T>(server: string, path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(apiUrl(server, path), {
      ...init,
      signal: ctrl.signal,
      headers: {
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
      },
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new ApiError(res.status, data.error ?? `Kesalahan server (${res.status})`);
    return data as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, 'Tidak dapat terhubung ke server');
  } finally {
    clearTimeout(timer);
  }
}

export interface AuthResult {
  token: string;
  user: { id: string; email: string };
}

export const api = {
  health: (server: string) => request<{ ok: boolean; version: string }>(server, '/api/health'),
  register: (server: string, email: string, password: string) =>
    request<AuthResult>(server, '/api/auth/register', { method: 'POST', body: JSON.stringify({ email, password }) }),
  login: (server: string, email: string, password: string) =>
    request<AuthResult>(server, '/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  sync: (server: string, token: string, body: SyncRequest) =>
    request<SyncResponse>(server, '/api/sync', { method: 'POST', token, body: JSON.stringify(body) }),
  deleteAccount: (server: string, token: string, password: string) =>
    request<{ ok: boolean }>(server, '/api/account', { method: 'DELETE', token, body: JSON.stringify({ password }) }),
};
