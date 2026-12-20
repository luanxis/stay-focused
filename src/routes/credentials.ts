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

    // Atomic guard: delete only if the user keeps another passkey or still has
    // an unused backup code, so concurrent deletes cannot remove the last one.
    const deleted = await c.env.DB.prepare(
      `DELETE FROM credentials
       WHERE credential_id = ?1 AND user_id = ?2
         AND (
           (SELECT COUNT(*) FROM credentials WHERE user_id = ?2) > 1
           OR EXISTS (
             SELECT 1 FROM recovery_codes WHERE user_id = ?2 AND used_at IS NULL
           )
         )`,
    )
      .bind(credentialId, session.userId)
      .run();

    if (!deleted.meta.changes) {
      const exists = await c.env.DB.prepare(
        'SELECT 1 AS ok FROM credentials WHERE credential_id = ?1 AND user_id = ?2',
      )
        .bind(credentialId, session.userId)
        .first<{ ok: number }>();
      if (!exists) {
        throw new HTTPException(404, {
          message: errorMessage(c, 'credentials.notFound'),
        });
      }
      throw new HTTPException(409, {
        message: errorMessage(c, 'credentials.lastPasskeyNeedsCodes'),
      });
    }

    // The removed passkey may be the one that authorized other devices:
    // revoke every other session of this user, keeping the current one.
    await c.env.DB.prepare(
      'DELETE FROM sessions WHERE user_id = ?1 AND token_hash <> ?2',
    )
      .bind(session.userId, session.tokenHash)
      .run();
    return c.json({ ok: true });
  });
