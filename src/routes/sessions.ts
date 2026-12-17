import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { SessionRow } from '../lib/db';
import { nowIso } from '../lib/crypto';
import { errorMessage } from '../lib/i18n';
import { requireFullSession } from '../lib/session';

const SESSION_COLUMNS = `
  id, token_hash, user_id, scope, device_label, country, city, auth_method,
  created_at, expires_at, last_seen_at`;

export const sessionRoutes = new Hono<{ Bindings: CloudflareBindings }>()
  .get('/', async (c) => {
    const session = await requireFullSession(c);
    const { results } = await c.env.DB.prepare(
      `SELECT ${SESSION_COLUMNS} FROM sessions
       WHERE user_id = ?1 AND expires_at > ?2
       ORDER BY last_seen_at DESC LIMIT 20`,
    )
      .bind(session.userId, nowIso())
      .all<SessionRow>();
    return c.json({
      sessions: results.map((row) => ({
        id: row.id,
        deviceLabel: row.device_label,
        country: row.country,
        city: row.city,
        authMethod: row.auth_method,
        scope: row.scope,
        createdAt: row.created_at,
        lastSeenAt: row.last_seen_at,
        isCurrent: row.token_hash === session.tokenHash,
      })),
    });
  })
  // Static segment must be declared before '/:id'.
  .post('/revoke-others', async (c) => {
    const session = await requireFullSession(c);
    const result = await c.env.DB.prepare(
      'DELETE FROM sessions WHERE user_id = ?1 AND token_hash <> ?2',
    )
      .bind(session.userId, session.tokenHash)
      .run();
    return c.json({ ok: true, revoked: result.meta.changes });
  })
  .delete('/:id', async (c) => {
    const session = await requireFullSession(c);
    const result = await c.env.DB.prepare(
      'DELETE FROM sessions WHERE id = ?1 AND user_id = ?2',
    )
      .bind(c.req.param('id'), session.userId)
      .run();
    if (!result.meta.changes) {
      throw new HTTPException(404, {
        message: errorMessage(c, 'sessions.notFound'),
      });
    }
    return c.json({ ok: true });
  });
