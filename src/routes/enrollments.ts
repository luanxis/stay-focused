import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import {
  generateDeviceEnrollmentCode,
  isoAfterMs,
  normalizeRecoveryCode,
  nowIso,
  sha256Hex,
} from '../lib/crypto';
import { enforceRateLimit, clientIp } from '../lib/http';
import { errorMessage } from '../lib/i18n';
import { createSession, requireFullSession } from '../lib/session';
import { jsonValidator } from '../lib/validator';

const ENROLLMENT_TTL_MS = 10 * 60 * 1000;

const emptySchema = z.object({}).strict();

const redeemSchema = z.object({
  code: z.string().trim().min(4).max(64),
});

export const enrollmentRoutes = new Hono<{ Bindings: CloudflareBindings }>()
  // Mint: only a full (logged-in) session can create a pairing code.
  .post('/', jsonValidator(emptySchema), async (c) => {
    const session = await requireFullSession(c);
    await enforceRateLimit(c, `device-enroll-mint:${session.userId}`);
    const { code, hash } = await generateDeviceEnrollmentCode();
    const now = nowIso();
    const expiresAt = isoAfterMs(ENROLLMENT_TTL_MS);
    // At most one valid pairing code per user: retire previous unused codes in
    // the same batch as the insert.
    await c.env.DB.batch([
      c.env.DB.prepare(
        'UPDATE device_enrollments SET used_at = ?1 WHERE user_id = ?2 AND used_at IS NULL',
      ).bind(now, session.userId),
      c.env.DB.prepare(
        `INSERT INTO device_enrollments (id, user_id, code_hash, created_at, expires_at)
         VALUES (?1, ?2, ?3, ?4, ?5)`,
      ).bind(crypto.randomUUID(), session.userId, hash, now, expiresAt),
    ]);
    return c.json({ code, expiresAt });
  })
  // Redeem: atomically consumes the code and opens the restricted
  // (recovery-scoped) session, which may only register a new passkey.
  .post('/redeem', jsonValidator(redeemSchema), async (c) => {
    await enforceRateLimit(c, `device-enroll-redeem:${clientIp(c)}`);
    const { code } = c.req.valid('json');
    const hash = await sha256Hex(normalizeRecoveryCode(code));
    const row = await c.env.DB.prepare(
      `UPDATE device_enrollments SET used_at = ?1
       WHERE code_hash = ?2 AND used_at IS NULL AND expires_at > ?3
       RETURNING id, user_id`,
    )
      .bind(nowIso(), hash, nowIso())
      .first<{ id: string; user_id: string }>();
    if (!row) {
      throw new HTTPException(401, {
        message: errorMessage(c, 'enrollment.invalidOrExpired'),
      });
    }
    await createSession(c, row.user_id, 'recovery', 'enroll');
    return c.json({ ok: true, scope: 'recovery', purpose: 'enroll' });
  });
