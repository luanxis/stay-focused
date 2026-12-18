import { Hono } from 'hono';
import { z } from 'zod';
import { isoAfterMs, nowIso } from '../lib/crypto';
import type { ActiveTimerRow } from '../lib/db';
import { requireFullSession } from '../lib/session';
import { jsonValidator } from '../lib/validator';

const ACTIVE_TTL_MS = 26 * 60 * 60 * 1000;
const TOMBSTONE_TTL_MS = 5 * 60 * 1000;

const snapshotSchema = z
  .object({
    phase: z.enum(['focus', 'break']).optional(),
    durationSeconds: z.number().int().positive().max(24 * 60 * 60),
    focusDurationSeconds: z.number().int().positive().max(24 * 60 * 60).optional(),
    breakDurationSeconds: z.number().int().min(0).max(24 * 60 * 60).optional(),
    intention: z.string().max(500),
    distractions: z.number().int().min(0).max(10_000),
    segmentStartedAtEpoch: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    elapsedBeforePauseSeconds: z.number().int().min(0).max(24 * 60 * 60),
    status: z.enum(['running', 'paused']),
    createdAtEpoch: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    updatedAtEpoch: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    subjectId: z.string().uuid().optional().nullable(),
    subjectLabel: z.string().max(64).optional().nullable(),
  })
  .strict();

const putSchema = z.object({
  originDeviceId: z.string().min(1).max(128),
  snapshot: snapshotSchema,
});

function parseState(row: ActiveTimerRow | null): unknown {
  if (!row || !row.state_json) return null;
  try {
    return JSON.parse(row.state_json) as unknown;
  } catch {
    return null;
  }
}

export const activeTimerRoutes = new Hono<{ Bindings: CloudflareBindings }>()
  .get('/', async (c) => {
    const session = await requireFullSession(c);
    const now = nowIso();
    const row = await c.env.DB.prepare(
      `SELECT user_id, state_json, origin_device_id, updated_at, expires_at
       FROM active_timers WHERE user_id = ?1 AND expires_at > ?2`,
    )
      .bind(session.userId, now)
      .first<ActiveTimerRow>();
    if (!row) {
      return c.json({ activeTimer: null, originDeviceId: null, updatedAt: null });
    }
    return c.json({
      activeTimer: parseState(row),
      originDeviceId: row.origin_device_id,
      updatedAt: row.updated_at,
    });
  })
  .put('/', jsonValidator(putSchema), async (c) => {
    const session = await requireFullSession(c);
    const { originDeviceId, snapshot } = c.req.valid('json');
    const now = nowIso();
    await c.env.DB.prepare(
      `INSERT INTO active_timers (user_id, state_json, origin_device_id, updated_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(user_id) DO UPDATE SET
         state_json = excluded.state_json,
         origin_device_id = excluded.origin_device_id,
         updated_at = excluded.updated_at,
         expires_at = excluded.expires_at`,
    )
      .bind(
        session.userId,
        JSON.stringify(snapshot),
        originDeviceId,
        now,
        isoAfterMs(ACTIVE_TTL_MS),
      )
      .run();
    return c.json({ ok: true, updatedAt: now });
  })
  .delete('/', async (c) => {
    const session = await requireFullSession(c);
    const originDeviceId = c.req.query('origin')?.slice(0, 128) ?? null;
    const now = nowIso();
    await c.env.DB.prepare(
      `INSERT INTO active_timers (user_id, state_json, origin_device_id, updated_at, expires_at)
       VALUES (?1, NULL, ?2, ?3, ?4)
       ON CONFLICT(user_id) DO UPDATE SET
         state_json = NULL,
         origin_device_id = excluded.origin_device_id,
         updated_at = excluded.updated_at,
         expires_at = excluded.expires_at`,
    )
      .bind(session.userId, originDeviceId, now, isoAfterMs(TOMBSTONE_TTL_MS))
      .run();
    return c.json({ ok: true, updatedAt: now });
  });
