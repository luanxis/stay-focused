import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { FocusSessionRow } from '../lib/db';
import { errorMessage } from '../lib/i18n';
import { requireFullSession } from '../lib/session';
import { jsonValidator } from '../lib/validator';

const focusSessionSchema = z
  .object({
    id: z.string().uuid(),
    intention: z.string().max(500).default(''),
    plannedSeconds: z.number().int().positive().max(24 * 60 * 60),
    actualSeconds: z.number().int().min(0).max(24 * 60 * 60),
    startedAt: z.string().datetime(),
    endedAt: z.string().datetime(),
    completed: z.boolean(),
    distractions: z.number().int().min(0).max(10_000).default(0),
    note: z.string().max(1000).default(''),
    subjectId: z.string().uuid().optional().nullable(),
    // Snapshot kept when the subject no longer exists on this account.
    subjectLabel: z.string().trim().max(64).optional().nullable(),
  })
  .refine((s) => Date.parse(s.endedAt) >= Date.parse(s.startedAt), {
    message: 'endedAt must not be before startedAt',
    path: ['endedAt'],
  });

const pushSchema = z.object({
  sessions: z.array(focusSessionSchema).min(1).max(100),
});

const PULL_PAGE_SIZE = 2000;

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
    subjectId: row.subject_id,
    subjectLabel: row.subject_label,
  };
}

export const syncRoutes = new Hono<{ Bindings: CloudflareBindings }>()
  // Append-only and idempotent (INSERT OR IGNORE by client UUID):
  // re-sending the offline queue as often as needed is safe.
  .post('/push', jsonValidator(pushSchema), async (c) => {
    const session = await requireFullSession(c);
    const { sessions } = c.req.valid('json');
    // Canonical ISO UTC: lexicographic order in SQL matches chronological order.
    const normalized = sessions.map((s) => ({
      ...s,
      startedAt: new Date(s.startedAt).toISOString(),
      endedAt: new Date(s.endedAt).toISOString(),
    }));

    // A client UUID is global: never let one account overwrite/claim another's.
    const ids = normalized.map((s) => s.id);
    const placeholders = ids.map((_, index) => `?${index + 1}`).join(', ');
    const conflicts = await c.env.DB.prepare(
      `SELECT id FROM focus_sessions
       WHERE id IN (${placeholders}) AND user_id <> ?${ids.length + 1}`,
    )
      .bind(...ids, session.userId)
      .all<{ id: string }>();
    if (conflicts.results.length > 0) {
      throw new HTTPException(409, {
        message: errorMessage(c, 'validation.invalidData'),
      });
    }

    const subjectRows = await c.env.DB.prepare(
      'SELECT id, name FROM subjects WHERE user_id = ?1',
    )
      .bind(session.userId)
      .all<{ id: string; name: string }>();
    const subjectNames = new Map(subjectRows.results.map((row) => [row.id, row.name]));
    const stmts = normalized.map((s) => {
      const knownSubjectName = s.subjectId ? subjectNames.get(s.subjectId) : undefined;
      const subjectId = knownSubjectName && s.subjectId ? s.subjectId : null;
      // Known subject: server name wins. Unknown/deleted subject: keep the
      // client's label as a snapshot instead of dropping both fields.
      const subjectLabel = knownSubjectName ?? s.subjectLabel ?? null;
      return c.env.DB.prepare(
        `INSERT OR IGNORE INTO focus_sessions
           (id, user_id, intention, planned_seconds, actual_seconds, started_at,
            ended_at, completed, distractions, note, subject_id, subject_label, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`,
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
        subjectId,
        subjectLabel,
        s.endedAt,
      );
    });
    const results = await c.env.DB.batch(stmts);
    const inserted = results.reduce((sum, result) => sum + (result.meta.changes ?? 0), 0);
    return c.json({
      ok: true,
      received: sessions.length,
      inserted,
      ignored: sessions.length - inserted,
    });
  })
  .get('/pull', async (c) => {
    const session = await requireFullSession(c);
    // Stable keyset pagination by (ended_at, id) ASC. Accepted cursors:
    //   ?cursor=<ended_at>|<id>  (opaque token returned as nextCursor)
    //   ?after=<ended_at>&afterId=<id>
    //   ?since=<ISO>             (inclusive lower bound, first page only)
    const cursor = c.req.query('cursor');
    const afterParam = c.req.query('after');
    const afterIdParam = c.req.query('afterId');
    const since = c.req.query('since');

    let after: string | null = null;
    let afterId = '';
    if (cursor) {
      const separator = cursor.lastIndexOf('|');
      if (separator > 0) {
        after = cursor.slice(0, separator);
        afterId = cursor.slice(separator + 1);
      }
    }
    if (afterParam) {
      after = afterParam;
      afterId = afterIdParam ?? '';
    }

    const conditions = ['user_id = ?1'];
    const binds: unknown[] = [session.userId];
    if (after !== null) {
      conditions.push('(ended_at > ?2 OR (ended_at = ?2 AND id > ?3))');
      binds.push(after, afterId);
    } else if (since) {
      conditions.push('ended_at >= ?2');
      binds.push(since);
    }

    const { results } = await c.env.DB.prepare(
      `SELECT id, user_id, intention, planned_seconds, actual_seconds, started_at,
              ended_at, completed, distractions, note, subject_id, subject_label, created_at
       FROM focus_sessions WHERE ${conditions.join(' AND ')}
       ORDER BY ended_at ASC, id ASC LIMIT ${PULL_PAGE_SIZE + 1}`,
    )
      .bind(...binds)
      .all<FocusSessionRow>();

    const hasMore = results.length > PULL_PAGE_SIZE;
    const page = hasMore ? results.slice(0, PULL_PAGE_SIZE) : results;
    const last = page[page.length - 1];
    return c.json({
      sessions: page.map(toClient),
      nextCursor: hasMore && last ? `${last.ended_at}|${last.id}` : null,
      hasMore,
    });
  });
