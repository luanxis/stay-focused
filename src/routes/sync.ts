import { Hono } from 'hono';
import { z } from 'zod';
import type { FocusSessionRow } from '../lib/db';
import { requireFullSession } from '../lib/session';
import { jsonValidator } from '../lib/validator';

const focusSessionSchema = z.object({
  id: z.string().uuid(),
  intention: z.string().max(500).default(''),
  plannedSeconds: z.number().int().positive().max(24 * 60 * 60),
  actualSeconds: z.number().int().min(0).max(24 * 60 * 60),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  completed: z.boolean(),
  distractions: z.number().int().min(0).max(10_000).default(0),
  note: z.string().max(1000).default(''),
});

const pushSchema = z.object({
  sessions: z.array(focusSessionSchema).min(1).max(100),
});

function toClient(row: FocusSessionRow) {
  return {
    id: row.id,
    intention: row.intention,
    plannedSeconds: row.planned_seconds,
    actualSeconds: row.actual_seconds,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    completed: row.completed === 1,
    distractions: row.distractions,
    note: row.note,
  };
}

export const syncRoutes = new Hono<{ Bindings: CloudflareBindings }>()
  // Append-only and idempotent (INSERT OR IGNORE by client UUID):
  // re-sending the offline queue as often as needed is safe.
  .post('/push', jsonValidator(pushSchema), async (c) => {
    const session = await requireFullSession(c);
    const { sessions } = c.req.valid('json');
    const stmts = sessions.map((s) =>
      c.env.DB.prepare(
        `INSERT OR IGNORE INTO focus_sessions
           (id, user_id, intention, planned_seconds, actual_seconds, started_at,
            ended_at, completed, distractions, note, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`,
      ).bind(
        s.id,
        session.userId,
        s.intention,
        s.plannedSeconds,
        s.actualSeconds,
        s.startedAt,
        s.endedAt,
        s.completed ? 1 : 0,
        s.distractions,
        s.note,
        s.endedAt,
      ),
    );
    await c.env.DB.batch(stmts);
    return c.json({ ok: true, received: sessions.length });
  })
  .get('/pull', async (c) => {
    const session = await requireFullSession(c);
    const { results } = await c.env.DB.prepare(
      `SELECT id, user_id, intention, planned_seconds, actual_seconds, started_at,
              ended_at, completed, distractions, note, created_at
       FROM focus_sessions WHERE user_id = ?1
       ORDER BY ended_at ASC, id ASC LIMIT 2000`,
    )
      .bind(session.userId)
      .all<FocusSessionRow>();
    return c.json({ sessions: results.map(toClient) });
  });
