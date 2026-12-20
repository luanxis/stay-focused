import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { nowIso } from '../lib/crypto';
import type { ReviewRow } from '../lib/db';
import { errorMessage, localeFromRequest } from '../lib/i18n';
import { requireFullSession } from '../lib/session';
import { jsonValidator } from '../lib/validator';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_INTERVAL_DAYS = 30;

export const reviewGradeSchema = z.enum(['again', 'hard', 'good', 'easy']);
export type ReviewGrade = z.infer<typeof reviewGradeSchema>;

/**
 * Simplified SRS-style intervals (not the full FSRS model, which schedules
 * individual flashcards): first scheduling uses fixed steps, later reviews
 * scale the current interval by grade, capped at 30 days.
 */
export function nextIntervalDays(
  grade: ReviewGrade,
  currentIntervalDays: number,
  repetitions: number,
): number {
  if (grade === 'again') return 1;
  if (repetitions === 0) {
    return grade === 'hard' ? 2 : grade === 'good' ? 4 : 7;
  }
  const scaled =
    grade === 'hard'
      ? Math.max(2, Math.round(currentIntervalDays * 1.2))
      : grade === 'good'
        ? Math.max(2, Math.round(currentIntervalDays * 1.5))
        : Math.max(3, Math.round(currentIntervalDays * 2));
  return Math.min(MAX_INTERVAL_DAYS, scaled);
}

function dueAtForGrade(grade: ReviewGrade, current: number, repetitions: number): string {
  return new Date(Date.now() + nextIntervalDays(grade, current, repetitions) * DAY_MS).toISOString();
}

const createSchema = z
  .object({
    grade: reviewGradeSchema,
    sourceSessionId: z.string().uuid().optional().nullable(),
    subjectId: z.string().uuid().optional().nullable(),
    topic: z.string().trim().max(500).optional(),
  })
  .refine((data) => Boolean(data.sourceSessionId || data.topic?.trim()), {
    message: 'topic or sourceSessionId is required',
  });

const completeSchema = z.object({
  grade: reviewGradeSchema,
  // Optional optimistic-concurrency token: clients that echo the review's
  // current repetitions make retries idempotent instead of applying twice.
  repetitions: z.number().int().min(0).max(1_000_000).optional(),
});

/** D1 surfaces SQLite constraint violations as errors with a UNIQUE message. */
function isUniqueConstraintError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /UNIQUE constraint failed/i.test(message);
}

function toClient(row: ReviewRow) {
  return {
    id: row.id,
    subjectId: row.subject_id,
    subjectLabel: row.subject_label,
    topic: row.topic,
    dueAt: row.due_at,
    intervalDays: row.interval_days,
    repetitions: row.repetitions,
    sourceSessionId: row.source_session_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const reviewRoutes = new Hono<{ Bindings: CloudflareBindings }>()
  .get('/', async (c) => {
    const session = await requireFullSession(c);
    const { results } = await c.env.DB.prepare(
      `SELECT id, user_id, subject_id, subject_label, topic, due_at, interval_days,
              repetitions, source_session_id, created_at, updated_at
       FROM reviews WHERE user_id = ?1
       ORDER BY due_at ASC, created_at ASC LIMIT 200`,
    )
      .bind(session.userId)
      .all<ReviewRow>();
    return c.json({ reviews: results.map(toClient) });
  })
  .post('/', jsonValidator(createSchema), async (c) => {
    const session = await requireFullSession(c);
    const body = c.req.valid('json');

    let subjectId: string | null = null;
    let subjectLabel: string | null = null;
    let topic: string;
    let sourceSessionId: string | null = null;

    if (body.sourceSessionId) {
      sourceSessionId = body.sourceSessionId;
      const focus = await c.env.DB.prepare(
        `SELECT subject_id, subject_label, intention FROM focus_sessions
         WHERE id = ?1 AND user_id = ?2`,
      )
        .bind(sourceSessionId, session.userId)
        .first<{ subject_id: string | null; subject_label: string | null; intention: string }>();
      if (!focus) {
        throw new HTTPException(404, {
          message: errorMessage(c, 'sessions.notFound'),
        });
      }
      const existing = await c.env.DB.prepare(
        'SELECT id FROM reviews WHERE source_session_id = ?1',
      )
        .bind(sourceSessionId)
        .first<{ id: string }>();
      if (existing) {
        throw new HTTPException(409, {
          message: errorMessage(c, 'reviews.alreadyScheduled'),
        });
      }
      subjectId = focus.subject_id;
      subjectLabel = focus.subject_label;
      topic =
        focus.intention ||
        focus.subject_label ||
        (localeFromRequest(c) === 'pt-BR' ? 'Sessão de foco' : 'Focus session');
    } else {
      topic = body.topic!;
      if (body.subjectId) {
        const subject = await c.env.DB.prepare(
          'SELECT name FROM subjects WHERE id = ?1 AND user_id = ?2',
        )
          .bind(body.subjectId, session.userId)
          .first<{ name: string }>();
        if (subject) {
          subjectId = body.subjectId;
          subjectLabel = subject.name;
        }
      }
    }

    const now = nowIso();
    const row: ReviewRow = {
      id: crypto.randomUUID(),
      user_id: session.userId,
      subject_id: subjectId,
      subject_label: subjectLabel,
      topic,
      due_at: dueAtForGrade(body.grade, 1, 0),
      interval_days: nextIntervalDays(body.grade, 1, 0),
      repetitions: 0,
      source_session_id: sourceSessionId,
      created_at: now,
      updated_at: now,
    };
    await c.env.DB.prepare(
      `INSERT INTO reviews
         (id, user_id, subject_id, subject_label, topic, due_at, interval_days,
          repetitions, source_session_id, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`,
    )
      .bind(
        row.id,
        row.user_id,
        row.subject_id,
        row.subject_label,
        row.topic,
        row.due_at,
        row.interval_days,
        row.repetitions,
        row.source_session_id,
        row.created_at,
        row.updated_at,
      )
      .run()
      // The pre-check above races with concurrent requests; the partial unique
      // index on source_session_id is the real guard, so map it to 409.
      .catch((error: unknown) => {
        if (isUniqueConstraintError(error)) {
          throw new HTTPException(409, {
            message: errorMessage(c, 'reviews.alreadyScheduled'),
          });
        }
        throw error;
      });
    return c.json({ review: toClient(row) }, 201);
  })
  .post('/:id/complete', jsonValidator(completeSchema), async (c) => {
    const session = await requireFullSession(c);
    const { grade, repetitions: expectedFromClient } = c.req.valid('json');
    const row = await c.env.DB.prepare(
      `SELECT id, user_id, subject_id, subject_label, topic, due_at, interval_days,
              repetitions, source_session_id, created_at, updated_at
       FROM reviews WHERE id = ?1 AND user_id = ?2`,
    )
      .bind(c.req.param('id'), session.userId)
      .first<ReviewRow>();
    if (!row) {
      throw new HTTPException(404, {
        message: errorMessage(c, 'reviews.notFound'),
      });
    }
    const intervalDays = nextIntervalDays(grade, row.interval_days, row.repetitions);
    // "again" resets the streak so the next good/hard/easy uses the fixed steps.
    const repetitions = grade === 'again' ? 0 : row.repetitions + 1;
    const updated: ReviewRow = {
      ...row,
      due_at: new Date(Date.now() + intervalDays * DAY_MS).toISOString(),
      interval_days: intervalDays,
      repetitions,
      updated_at: nowIso(),
    };
    // Guarded by repetitions: a concurrent/retried completion matches no row
    // and gets 409 instead of silently advancing the schedule twice.
    const result = await c.env.DB.prepare(
      `UPDATE reviews SET due_at = ?1, interval_days = ?2, repetitions = ?3, updated_at = ?4
       WHERE id = ?5 AND user_id = ?6 AND repetitions = ?7`,
    )
      .bind(
        updated.due_at,
        updated.interval_days,
        updated.repetitions,
        updated.updated_at,
        updated.id,
        session.userId,
        expectedFromClient ?? row.repetitions,
      )
      .run();
    if (!result.meta.changes) {
      throw new HTTPException(409, {
        message: errorMessage(c, 'reviews.notFound'),
      });
    }
    return c.json({ review: toClient(updated) });
  })
  .delete('/:id', async (c) => {
    const session = await requireFullSession(c);
    const result = await c.env.DB.prepare(
      'DELETE FROM reviews WHERE id = ?1 AND user_id = ?2',
    )
      .bind(c.req.param('id'), session.userId)
      .run();
    if (!result.meta.changes) {
      throw new HTTPException(404, {
        message: errorMessage(c, 'reviews.notFound'),
      });
    }
    return c.json({ ok: true });
  });
