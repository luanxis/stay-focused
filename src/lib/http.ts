import { HTTPException } from 'hono/http-exception';
import type { Context } from 'hono';
import { errorMessage } from './i18n';

type AppContext = Context<{ Bindings: CloudflareBindings }>;

export function expectedOrigins(c: AppContext): string[] {
  return (c.env.EXPECTED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Public registration gate. Default "false" keeps the app single-user:
 * anonymous sign-up is only accepted for the very first account, unless
 * PUBLIC_REGISTRATION=true opens it to everyone. String() compare because
 * the generated binding types pin the config-file literal ("false").
 */
export function isPublicRegistration(c: AppContext): boolean {
  return String(c.env.PUBLIC_REGISTRATION ?? '') === 'true';
}

export function clientIp(c: AppContext): string {
  return c.req.header('CF-Connecting-IP') ?? 'unknown';
}

/**
 * Native Cloudflare rate limiting (`ratelimits` binding).
 * Docs caveat: the limit is per location (colo), not global — enough as
 * anti-spam/anti-brute-force protection for this personal MVP.
 */
export async function enforceRateLimit(
  c: AppContext,
  key: string,
): Promise<void> {
  const limiter = c.env.AUTH_RATE_LIMITER;
  if (!limiter) return;
  const { success } = await limiter.limit({ key });
  if (!success) {
    throw new HTTPException(429, {
      message: errorMessage(c, 'http.tooManyAttempts'),
    });
  }
}
