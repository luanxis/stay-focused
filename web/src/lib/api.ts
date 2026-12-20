import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/browser';
import type { ActiveTimer, FocusSessionRecord } from './storage';

export interface MeResponse {
  authenticated: boolean;
  registrationOpen?: boolean;
  scope?: 'full' | 'recovery';
  user?: { displayName: string };
}

export interface CredentialItem {
  id: string;
  deviceName: string;
  deviceType: string | null;
  backedUp: boolean;
  transports: string[];
  aaguid: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface ActiveSession {
  id: string | null;
  deviceLabel: string | null;
  country: string | null;
  city: string | null;
  authMethod: string;
  scope: string;
  createdAt: string;
  lastSeenAt: string;
  isCurrent: boolean;
}

export interface SubjectItem {
  id: string;
  name: string;
  createdAt: string;
}

export type ReviewGrade = 'again' | 'hard' | 'good' | 'easy';

export interface PullSessionsParams {
  since?: string;
  cursor?: string;
}

export interface PullSessionsResult {
  sessions: Array<Omit<FocusSessionRecord, 'pendingSync'>>;
  hasMore?: boolean;
  nextCursor?: string | null;
}

export interface ReviewItem {
  id: string;
  subjectId: string | null;
  subjectLabel: string | null;
  topic: string;
  dueAt: string;
  intervalDays: number;
  repetitions: number;
  sourceSessionId: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RegisterVerifyResult {
  verified: boolean;
  bootstrapped: boolean;
  promoted?: boolean;
  recoveryCodes?: string[];
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

import type { Locale } from './i18n';

let currentLocale: Locale = 'en';

/** Sets the locale sent as Accept-Language so server errors come localized. */
export function setApiLocale(locale: Locale): void {
  currentLocale = locale;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const method = init?.method ?? 'GET';
  const headers: Record<string, string> = { 'Accept-Language': currentLocale };
  if (method !== 'GET') headers['Content-Type'] = 'application/json';

  const response = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (!response.ok) {
    throw new ApiError(data.error ?? `Erro ${response.status}`, response.status);
  }
  return data;
}

function postBody(body: unknown): RequestInit {
  return { method: 'POST', body: JSON.stringify(body) };
}

export const api = {
  getMe: () => request<MeResponse>('/api/me'),

  registerOptions: (displayName?: string) =>
    request<PublicKeyCredentialCreationOptionsJSON>(
      '/api/auth/register/options',
      postBody(displayName ? { displayName } : {}),
    ),
  registerVerify: (response: RegistrationResponseJSON) =>
    request<RegisterVerifyResult>('/api/auth/register/verify', postBody(response)),

  loginOptions: () =>
    request<PublicKeyCredentialRequestOptionsJSON>(
      '/api/auth/login/options',
      postBody({}),
    ),
  loginVerify: (response: AuthenticationResponseJSON) =>
    request<{ verified: boolean }>('/api/auth/login/verify', postBody(response)),

  recoveryVerify: (code: string) =>
    request<{ verified: boolean; scope: string }>(
      '/api/auth/recovery/verify',
      postBody({ code }),
    ),
  regenerateRecoveryCodes: () =>
    request<{ recoveryCodes: string[] }>(
      '/api/auth/recovery-codes/regenerate',
      postBody({}),
    ),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', postBody({})),

  createEnrollmentCode: () =>
    request<{ code: string; expiresAt: string }>(
      '/api/device-enrollments',
      postBody({}),
    ),
  redeemEnrollmentCode: (code: string) =>
    request<{ ok: boolean; scope: string; purpose: string }>(
      '/api/device-enrollments/redeem',
      postBody({ code }),
    ),

  listCredentials: () =>
    request<{ credentials: CredentialItem[] }>('/api/credentials'),
  renameCredential: (id: string, deviceName: string) =>
    request<{ ok: boolean }>(`/api/credentials/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ deviceName }),
    }),
  deleteCredential: (id: string) =>
    request<{ ok: boolean }>(`/api/credentials/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  listSubjects: () => request<{ subjects: SubjectItem[] }>('/api/subjects'),
  createSubject: (name: string) =>
    request<{ subject: SubjectItem }>('/api/subjects', postBody({ name })),
  renameSubject: (id: string, name: string) =>
    request<{ ok: boolean }>(`/api/subjects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  deleteSubject: (id: string) =>
    request<{ ok: boolean }>(`/api/subjects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  listReviews: () => request<{ reviews: ReviewItem[] }>('/api/reviews'),
  createReviewFromSession: (sourceSessionId: string, grade: ReviewGrade) =>
    request<{ review: ReviewItem }>(
      '/api/reviews',
      postBody({ sourceSessionId, grade }),
    ),
  completeReview: (id: string, grade: ReviewGrade) =>
    request<{ review: ReviewItem }>(
      `/api/reviews/${encodeURIComponent(id)}/complete`,
      postBody({ grade }),
    ),

  listSessions: () => request<{ sessions: ActiveSession[] }>('/api/sessions'),
  revokeSession: (id: string) =>
    request<{ ok: boolean }>(`/api/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  revokeOtherSessions: () =>
    request<{ ok: boolean; revoked: number }>(
      '/api/sessions/revoke-others',
      postBody({}),
    ),

  pushSessions: (sessions: FocusSessionRecord[]) =>
    request<{ ok: boolean; received: number }>('/api/sync/push', {
      method: 'POST',
      body: JSON.stringify({
        sessions: sessions.map((s) => ({
          id: s.id,
          intention: s.intention,
          plannedSeconds: s.plannedSeconds,
          actualSeconds: s.actualSeconds,
          startedAt: s.startedAt,
          endedAt: s.endedAt,
          completed: s.completed,
          distractions: s.distractions,
          note: s.note,
          subjectId: s.subjectId,
        })),
      }),
    }),
  pullSessions: (params: PullSessionsParams = {}) => {
    const query = new URLSearchParams();
    if (params.since) query.set('since', params.since);
    if (params.cursor) query.set('cursor', params.cursor);
    const qs = query.toString();
    return request<PullSessionsResult>(`/api/sync/pull${qs ? `?${qs}` : ''}`);
  },

  getActiveTimer: () =>
    request<{
      activeTimer: ActiveTimer | null;
      originDeviceId: string | null;
      updatedAt: string | null;
    }>('/api/active-timer'),
  putActiveTimer: (originDeviceId: string, snapshot: ActiveTimer) =>
    request<{ ok: boolean; updatedAt: string }>('/api/active-timer', {
      method: 'PUT',
      body: JSON.stringify({ originDeviceId, snapshot }),
    }),
  clearActiveTimer: (originDeviceId: string) =>
    request<{ ok: boolean; updatedAt: string }>(
      `/api/active-timer?origin=${encodeURIComponent(originDeviceId)}`,
      { method: 'DELETE' },
    ),
};
