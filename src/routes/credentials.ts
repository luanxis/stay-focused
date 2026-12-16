import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { listCredentials, parseTransports } from '../lib/db';
import { errorMessage } from '../lib/i18n';
import { requireFullSession } from '../lib/session';
import { jsonValidator } from '../lib/validator';

const patchSchema = z.object({
  deviceName: z.string().trim().min(1).max(64),
});

export const credentialRoutes = new Hono<{ Bindings: CloudflareBindings }>()
  .get('/', async (c) => {
    const session = await requireFullSession(c);
    const rows = await listCredentials(c.env.DB, session.userId);
    return c.json({
      credentials: rows.map((cred) => ({
        id: cred.credential_id,
        deviceName: cred.device_name,
        deviceType: cred.device_type,
        backedUp: cred.backed_up === 1,
        transports: parseTransports(cred.transports),
        aaguid: cred.aaguid,
        createdAt: cred.created_at,
        lastUsedAt: cred.last_used_at,
      })),
    });
  })
  .patch('/:id', jsonValidator(patchSchema), async (c) => {
    const session = await requireFullSession(c);
    const { deviceName } = c.req.valid('json');
    const result = await c.env.DB.prepare(
      'UPDATE credentials SET device_name = ?1 WHERE credential_id = ?2 AND user_id = ?3',
    )
      .bind(deviceName, c.req.param('id'), session.userId)
      .run();
    if (!result.meta.changes) {
      throw new HTTPException(404, {
        message: errorMessage(c, 'credentials.notFound'),
      });
    }
    return c.json({ ok: true });
  })
  .delete('/:id', async (c) => {
    const session = await requireFullSession(c);
    const credentialId = c.req.param('id');

    const existing = await listCredentials(c.env.DB, session.userId);
    if (!existing.some((cred) => cred.credential_id === credentialId)) {
      throw new HTTPException(404, {
        message: errorMessage(c, 'credentials.notFound'),
      });
    }

    if (existing.length <= 1) {
      // Last passkey: only removable if an unused backup code remains.
      const codes = await c.env.DB.prepare(
        'SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ?1 AND used_at IS NULL',
      )
        .bind(session.userId)
        .first<{ n: number }>();
      if (!codes || codes.n === 0) {
        throw new HTTPException(409, {
          message: errorMessage(c, 'credentials.lastPasskeyNeedsCodes'),
        });
      }
    }

    await c.env.DB.prepare(
      'DELETE FROM credentials WHERE credential_id = ?1 AND user_id = ?2',
    )
      .bind(credentialId, session.userId)
      .run();
    return c.json({ ok: true });
  });
