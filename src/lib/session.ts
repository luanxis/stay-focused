import { getCookie, setCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import type { Context } from 'hono';
import { isoAfterMs, nowIso, randomToken, sha256Hex } from './crypto';
import { parseUserAgent } from './device';
import { errorMessage } from './i18n';
import type { SessionWithUserRow } from './db';

export type SessionScope = 'full' | 'recovery';
export type SessionAuthMethod = 'login' | 'recovery' | 'enroll';

export interface SessionInfo {
  sessionId: string | null;
  userId: string;
  displayName: string;
  scope: SessionScope;
  tokenHash: string;
}

const SESSION_COOKIE = 'sf_session';
// One pre-auth cookie per flow: a stale register challenge must not be able to
// consume a login challenge (or vice versa).
export type PreauthFlow = 'register' | 'login';
const PREAUTH_COOKIES: Record<PreauthFlow, string> = {
  register: 'sf_preauth_register',
  login: 'sf_preauth_login',
};
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
// Recovery/enroll sessions only exist to register a new passkey: keep them
// short-lived until they are promoted to a full session.
const RECOVERY_SESSION_MS = 60 * 60 * 1000;
const PREAUTH_MAX_AGE = 300;

type AppContext = Context<{ Bindings: CloudflareBindings }>;

const baseCookie = {
  path: '/',
  secure: true,
  httpOnly: true,
  sameSite: 'Lax',
} as const;

export async function getSessionInfo(c: AppContext): Promise<SessionInfo | null> {
  const token = getCookie(c, SESSION_COOKIE, 'host');
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const row = await c.env.DB.prepare(
    `SELECT s.id, s.token_hash, s.user_id, s.scope, s.device_label, s.country, s.city,
            s.auth_method, s.created_at, s.expires_at, s.last_seen_at,
            u.display_name
     FROM sessions s JOIN users u ON u.user_id = s.user_id
     WHERE s.token_hash = ?1`,
  )
    .bind(tokenHash)
    .first<SessionWithUserRow>();

  if (!row) return null;

  const now = nowIso();
  if (row.expires_at <= now) {
    await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1')
      .bind(tokenHash)
      .run();
    return null;
  }

  // Throttle last_seen updates to hourly to save D1 writes.
  if (Date.parse(row.last_seen_at) < Date.now() - 60 * 60 * 1000) {
    await c.env.DB.prepare(
      'UPDATE sessions SET last_seen_at = ?1 WHERE token_hash = ?2',
    )
      .bind(now, tokenHash)
      .run();
  }

  return {
    sessionId: row.id,
    userId: row.user_id,
    displayName: row.display_name,
    scope: row.scope,
    tokenHash: row.token_hash,
  };
}

export async function requireSession(c: AppContext): Promise<SessionInfo> {
  const session = await getSessionInfo(c);
  if (!session) {
    throw new HTTPException(401, { message: errorMessage(c, 'session.required') });
  }
  return session;
}

export async function requireFullSession(c: AppContext): Promise<SessionInfo> {
  const session = await requireSession(c);
  if (session.scope !== 'full') {
    throw new HTTPException(403, {
      message: errorMessage(c, 'session.recoveryRestricted'),
    });
  }
  return session;
}

export async function createSession(
  c: AppContext,
  userId: string,
  scope: SessionScope,
  authMethod: SessionAuthMethod = 'login',
): Promise<void> {
  const token = randomToken(32);
  const tokenHash = await sha256Hex(token);
  const now = nowIso();
  const lifetimeMs = scope === 'recovery' ? RECOVERY_SESSION_MS : SESSION_MS;
  const deviceLabel = parseUserAgent(c.req.header('User-Agent'));
  const cf = (c.req.raw as { cf?: { country?: string; city?: string } }).cf;
  await c.env.DB.prepare(
    `INSERT INTO sessions
       (id, token_hash, user_id, scope, device_label, country, city, auth_method,
        created_at, expires_at, last_seen_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`,
  )
    .bind(
      crypto.randomUUID(),
      tokenHash,
      userId,
      scope,
      deviceLabel,
      cf?.country ?? null,
      cf?.city ?? null,
      authMethod,
      now,
      isoAfterMs(lifetimeMs),
      now,
    )
    .run();

  setCookie(c, SESSION_COOKIE, token, {
    ...baseCookie,
    prefix: 'host',
    maxAge: Math.floor(lifetimeMs / 1000),
  });
}

export async function destroySession(c: AppContext): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE, 'host');
  if (token) {
    const tokenHash = await sha256Hex(token);
    await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1')
      .bind(tokenHash)
      .run();
  }
  clearSessionCookie(c);
}

export function clearSessionCookie(c: AppContext): void {
  setCookie(c, SESSION_COOKIE, '', { ...baseCookie, prefix: 'host', maxAge: 0 });
}

export function setPreauthCookie(
  c: AppContext,
  flow: PreauthFlow,
  value: string,
): void {
  setCookie(c, PREAUTH_COOKIES[flow], value, {
    ...baseCookie,
    prefix: 'host',
    maxAge: PREAUTH_MAX_AGE,
  });
}

export function getPreauthToken(
  c: AppContext,
  flow: PreauthFlow,
): string | undefined {
  return getCookie(c, PREAUTH_COOKIES[flow], 'host');
}

export function clearPreauthCookie(c: AppContext, flow: PreauthFlow): void {
  setCookie(c, PREAUTH_COOKIES[flow], '', {
    ...baseCookie,
    prefix: 'host',
    maxAge: 0,
  });
}
