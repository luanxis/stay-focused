import { getCookie, setCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import type { Context } from 'hono';
import { isoAfterMs, nowIso, randomToken, sha256Hex } from './crypto';
import { errorMessage } from './i18n';
import type { SessionWithUserRow } from './db';

export type SessionScope = 'full' | 'recovery';

export interface SessionInfo {
  userId: string;
  displayName: string;
  scope: SessionScope;
  tokenHash: string;
}

const SESSION_COOKIE = 'sf_session';
const PREAUTH_COOKIE = 'sf_preauth';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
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
    `SELECT s.token_hash, s.user_id, s.scope, s.created_at, s.expires_at, s.last_seen_at,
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
): Promise<void> {
  const token = randomToken(32);
  const tokenHash = await sha256Hex(token);
  const now = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO sessions (token_hash, user_id, scope, created_at, expires_at, last_seen_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
  )
    .bind(tokenHash, userId, scope, now, isoAfterMs(SESSION_MS), now)
    .run();

  setCookie(c, SESSION_COOKIE, token, {
    ...baseCookie,
    prefix: 'host',
    maxAge: Math.floor(SESSION_MS / 1000),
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

export function setPreauthCookie(c: AppContext, value: string): void {
  setCookie(c, PREAUTH_COOKIE, value, {
    ...baseCookie,
    prefix: 'host',
    maxAge: PREAUTH_MAX_AGE,
  });
}

export function getPreauthToken(c: AppContext): string | undefined {
  return getCookie(c, PREAUTH_COOKIE, 'host');
}

export function clearPreauthCookie(c: AppContext): void {
  setCookie(c, PREAUTH_COOKIE, '', { ...baseCookie, prefix: 'host', maxAge: 0 });
}
