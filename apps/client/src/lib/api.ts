import type { BackupData, SyncRequest, SyncResponse } from '@habit/core';
import { deviceInfo } from './device';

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
        ...(init.headers as Record<string, string> | undefined),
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

export interface Session {
  id: string;
  name: string;
  platform: 'android' | 'windows' | 'linux' | 'web';
  createdAt: number;
  lastSeen: number;
  current: boolean;
}

export interface SnapshotInfo {
  day: string;
  createdAt: number;
  habits: number;
  checkins: number;
}

const post = (body: object) => ({ method: 'POST', body: JSON.stringify(body) });

export const api = {
  health: (server: string) => request<{ ok: boolean; version: string }>(server, '/api/health'),
  register: (server: string, email: string, password: string) =>
    request<AuthResult>(server, '/api/auth/register', post({ email, password, device: deviceInfo() })),
  login: (server: string, email: string, password: string) =>
    request<AuthResult>(server, '/api/auth/login', post({ email, password, device: deviceInfo() })),
  recover: (server: string, email: string, code: string, password: string) =>
    request<AuthResult & { codesLeft: number }>(server, '/api/auth/recover', post({ email, code, password, device: deviceInfo() })),
  pairCreate: (server: string, token: string) => request<{ code: string; expiresAt: number }>(server, '/api/pair', { method: 'POST', token, body: '{}' }),
  pairClaim: (server: string, code: string) => request<AuthResult>(server, '/api/pair/claim', post({ code, device: deviceInfo() })),
  sessions: (server: string, token: string) => request<{ sessions: Session[] }>(server, '/api/sessions', { token }),
  revokeSession: (server: string, token: string, id: string) => request<{ ok: boolean }>(server, `/api/sessions/${encodeURIComponent(id)}`, { method: 'DELETE', token }),
  revokeOthers: (server: string, token: string) =>
    request<{ ok: boolean; token?: string }>(server, '/api/sessions/revoke-others', { method: 'POST', token, body: JSON.stringify({ device: deviceInfo() }) }),
  changePassword: (server: string, token: string, current: string, next: string) =>
    request<{ ok: boolean; token?: string }>(server, '/api/account/password', { method: 'POST', token, body: JSON.stringify({ current, next, device: deviceInfo() }) }),
  recoveryStatus: (server: string, token: string) => request<{ remaining: number }>(server, '/api/account/recovery-codes', { token }),
  recoveryCreate: (server: string, token: string, password: string) =>
    request<{ codes: string[] }>(server, '/api/account/recovery-codes', { method: 'POST', token, body: JSON.stringify({ password }) }),
  snapshots: (server: string, token: string) => request<{ snapshots: SnapshotInfo[] }>(server, '/api/snapshots', { token }),
  snapshot: (server: string, token: string, day: string) => request<BackupData & { day: string; createdAt: number }>(server, `/api/snapshots/${day}`, { token }),
  sync: (server: string, token: string, body: SyncRequest) =>
    request<SyncResponse>(server, '/api/sync', { method: 'POST', token, body: JSON.stringify(body) }),
  deleteAccount: (server: string, token: string, password: string) =>
    request<{ ok: boolean }>(server, '/api/account', { method: 'DELETE', token, body: JSON.stringify({ password }) }),
};
