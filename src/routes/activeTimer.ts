import { Hono } from 'hono';
import { z } from 'zod';
import { isoAfterMs, nowIso } from '../lib/crypto';
import type { ActiveTimerRow } from '../lib/db';
import { requireFullSession } from '../lib/session';
import { jsonValidator } from '../lib/validator';

// Both the active state and the tombstone (state_json NULL) live for the same
// window: a tombstone must outlive the timer it clears on other devices.
const ACTIVE_TTL_MS = 26 * 60 * 60 * 1000;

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

interface TimerState {
  updatedAtEpoch?: number;
}

function parseState(row: ActiveTimerRow | null): unknown {
  if (!row || !row.state_json) return null;
  try {
    return JSON.parse(row.state_json) as unknown;
  } catch {
    return null;
  }
}

/** Epoch carried inside the snapshot, when the client sent a valid one. */
function stateEpoch(state: unknown): number | null {
  if (!state || typeof state !== 'object') return null;
  const value = (state as TimerState).updatedAtEpoch;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** ?epoch= is optional: invalid or missing values fall back to the server clock. */
function queryEpoch(raw: string | undefined): number {
  if (raw === undefined) return Date.now();
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 0 ? value : Date.now();
}

interface ApplyResult {
  applied: boolean;
  updatedAt: string;
  originDeviceId: string | null;
  updatedAtEpoch: number | null;
}

/**
 * Last-writer-wins by client epoch: the write only lands when its epoch is not
 * older than the stored one. The server keeps its own ISO timestamp and the
 * winning device id, so a rejected write never clobbers them.
 */
async function applyTimerState(
  db: D1Database,
  userId: string,
  stateJson: string | null,
  originDeviceId: string | null,
  epoch: number,
): Promise<ApplyResult> {
  const now = nowIso();
  const result = await db
    .prepare(
      `INSERT INTO active_timers
         (user_id, state_json, origin_device_id, updated_at, updated_at_epoch, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(user_id) DO UPDATE SET
         state_json = excluded.state_json,
         origin_device_id = excluded.origin_device_id,
         updated_at = excluded.updated_at,
         updated_at_epoch = excluded.updated_at_epoch,
         expires_at = excluded.expires_at
       WHERE excluded.updated_at_epoch >= COALESCE(active_timers.updated_at_epoch, -1)`,
    )
    .bind(userId, stateJson, originDeviceId, now, epoch, isoAfterMs(ACTIVE_TTL_MS))
    .run();
  const row = await db
    .prepare(
      `SELECT origin_device_id, updated_at, updated_at_epoch
       FROM active_timers WHERE user_id = ?1`,
    )
    .bind(userId)
    .first<Pick<ActiveTimerRow, 'origin_device_id' | 'updated_at' | 'updated_at_epoch'>>();
  return {
    applied: (result.meta.changes ?? 0) > 0,
    updatedAt: row?.updated_at ?? now,
    originDeviceId: row?.origin_device_id ?? null,
    updatedAtEpoch: row?.updated_at_epoch ?? null,
  };
}

export const activeTimerRoutes = new Hono<{ Bindings: CloudflareBindings }>()
  .get('/', async (c) => {
    const session = await requireFullSession(c);
    const now = nowIso();
    const row = await c.env.DB.prepare(
      `SELECT user_id, state_json, origin_device_id, updated_at, updated_at_epoch, expires_at
       FROM active_timers WHERE user_id = ?1 AND expires_at > ?2`,
    )
      .bind(session.userId, now)
      .first<ActiveTimerRow>();
    if (!row) {
      return c.json({
        activeTimer: null,
        originDeviceId: null,
        updatedAt: null,
        updatedAtEpoch: null,
      });
    }
    const state = parseState(row);
    return c.json({
      activeTimer: state,
      originDeviceId: row.origin_device_id,
      updatedAt: row.updated_at,
      // Prefer the epoch the client stamped on the snapshot; the column is the
      // fallback for tombstones and older rows.
      updatedAtEpoch: stateEpoch(state) ?? row.updated_at_epoch ?? null,
    });
  })
  .put('/', jsonValidator(putSchema), async (c) => {
    const session = await requireFullSession(c);
    const { originDeviceId, snapshot } = c.req.valid('json');
    const epoch = snapshot.updatedAtEpoch ?? Date.now();
    const result = await applyTimerState(
      c.env.DB,
      session.userId,
      JSON.stringify(snapshot),
      originDeviceId,
      epoch,
    );
    return c.json({ ok: true, ...result });
  })
  .delete('/', async (c) => {
    const session = await requireFullSession(c);
    const originDeviceId = c.req.query('origin')?.slice(0, 128) ?? null;
    const epoch = queryEpoch(c.req.query('epoch'));
    const result = await applyTimerState(c.env.DB, session.userId, null, originDeviceId, epoch);
    return c.json({ ok: true, ...result });
  });
