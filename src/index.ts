import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { countUsers, cleanupExpired } from './lib/db';
import { expectedOrigins, isPublicRegistration } from './lib/http';
import { errorMessage } from './lib/i18n';
import { getSessionInfo } from './lib/session';
import { authRoutes } from './routes/auth';
import { credentialRoutes } from './routes/credentials';
import { enrollmentRoutes } from './routes/enrollments';
import { sessionRoutes } from './routes/sessions';
import { activeTimerRoutes } from './routes/activeTimer';
import { subjectRoutes } from './routes/subjects';
import { reviewRoutes } from './routes/reviews';
import { syncRoutes } from './routes/sync';

const app = new Hono<{ Bindings: CloudflareBindings }>();

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return c.json({ error: err.message || 'Erro' }, err.status);
  }
  console.error(err);
  return c.json({ error: errorMessage(c, 'server.internalError') }, 500);
});

// Security headers on every API response. Registered first so it also wraps
// the early rejections (415/403/413) from the protection middleware below.
app.use('/api/*', secureHeaders({ xFrameOptions: 'DENY' }));

// JSON API protection: application/json only (forces cross-origin preflight) +
// Origin allowlist for the environment. Hono's csrf() middleware only covers
// form content types, hence the custom check here.
app.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'no-store');

  const method = c.req.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const contentType = c.req.header('Content-Type') ?? '';
    if (!contentType.includes('application/json')) {
      return c.json({ error: errorMessage(c, 'server.contentTypeJson') }, 415);
    }
    // Cheapest possible rejection for forged passkey responses: legitimate
    // ones are 2-4 KB, so anything over 16 KB never reaches JSON/CBOR parsing.
    if (
      method === 'POST' &&
      /^\/api\/auth\/(register|login)\/verify$/.test(c.req.path)
    ) {
      const contentLength = Number(c.req.header('Content-Length') ?? '');
      if (Number.isFinite(contentLength) && contentLength > 16_384) {
        return c.json({ error: errorMessage(c, 'server.payloadTooLarge') }, 413);
      }
    }
    const origin = c.req.header('Origin');
    if (origin && !expectedOrigins(c).includes(origin)) {
      return c.json({ error: errorMessage(c, 'server.originNotAllowed') }, 403);
    }
  }
  await next();
});

app.get('/api/health', (c) => c.json({ ok: true, rpId: c.env.RP_ID }));

app.get('/api/config', async (c) => {
  const publicRegistration = isPublicRegistration(c);
  return c.json({
    rpName: c.env.RP_NAME,
    publicRegistration,
    registrationOpen:
      publicRegistration || (await countUsers(c.env.DB)) === 0,
  });
});

app.get('/api/me', async (c) => {
  const session = await getSessionInfo(c);
  if (!session) {
    return c.json({
      authenticated: false,
      registrationOpen:
        isPublicRegistration(c) || (await countUsers(c.env.DB)) === 0,
    });
  }
  return c.json({
    authenticated: true,
    scope: session.scope,
    user: { displayName: session.displayName },
  });
});

app.route('/api/auth', authRoutes);
app.route('/api/credentials', credentialRoutes);
app.route('/api/device-enrollments', enrollmentRoutes);
app.route('/api/sessions', sessionRoutes);
app.route('/api/active-timer', activeTimerRoutes);
app.route('/api/subjects', subjectRoutes);
app.route('/api/reviews', reviewRoutes);
app.route('/api/sync', syncRoutes);

app.notFound(async (c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: errorMessage(c, 'server.routeNotFound') }, 404);
  }
  // SPA: with run_worker_first, everything that is not /assets/* lands here;
  // the ASSETS binding + not_found_handling returns index.html. The static
  // asset response bypasses the API middleware, so it gets the same core
  // security headers here, plus a CSP. The theme bootstrap is an external
  // same-origin script (/theme-init.js), so script-src 'self' needs no hash.
  const res = await c.env.ASSETS.fetch(c.req.raw);
  const headers = new Headers(res.headers);
  headers.set(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
      "font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; " +
      "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  );
  headers.set('X-Frame-Options', 'DENY');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
});

export default {
  fetch: app.fetch,
  async scheduled(_event: unknown, env: CloudflareBindings): Promise<void> {
    await cleanupExpired(env.DB, new Date().toISOString());
  },
};
