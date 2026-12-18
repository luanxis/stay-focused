import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { nowIso } from '../lib/crypto';
import type { SubjectRow } from '../lib/db';
import { errorMessage } from '../lib/i18n';
import { requireFullSession } from '../lib/session';
import { jsonValidator } from '../lib/validator';

const createSchema = z.object({
  name: z.string().trim().min(1).max(64),
});

const renameSchema = createSchema;

function toClient(row: SubjectRow) {
  return { id: row.id, name: row.name, createdAt: row.created_at };
}

export const subjectRoutes = new Hono<{ Bindings: CloudflareBindings }>()
  .get('/', async (c) => {
    const session = await requireFullSession(c);
    const { results } = await c.env.DB.prepare(
      `SELECT id, user_id, name, created_at FROM subjects
       WHERE user_id = ?1 ORDER BY created_at ASC, name ASC`,
    )
      .bind(session.userId)
      .all<SubjectRow>();
    return c.json({ subjects: results.map(toClient) });
  })
  .post('/', jsonValidator(createSchema), async (c) => {
    const session = await requireFullSession(c);
    const { name } = c.req.valid('json');
    const row: SubjectRow = {
      id: crypto.randomUUID(),
      user_id: session.userId,
      name,
      created_at: nowIso(),
    };
    await c.env.DB.prepare(
      'INSERT INTO subjects (id, user_id, name, created_at) VALUES (?1, ?2, ?3, ?4)',
    )
      .bind(row.id, row.user_id, row.name, row.created_at)
      .run();
    return c.json({ subject: toClient(row) }, 201);
  })
  .patch('/:id', jsonValidator(renameSchema), async (c) => {
    const session = await requireFullSession(c);
    const { name } = c.req.valid('json');
    const result = await c.env.DB.prepare(
      'UPDATE subjects SET name = ?1 WHERE id = ?2 AND user_id = ?3',
    )
      .bind(name, c.req.param('id'), session.userId)
      .run();
    if (!result.meta.changes) {
      throw new HTTPException(404, {
        message: errorMessage(c, 'subjects.notFound'),
      });
    }
    return c.json({ ok: true });
  })
  .delete('/:id', async (c) => {
    const session = await requireFullSession(c);
    const result = await c.env.DB.prepare(
      'DELETE FROM subjects WHERE id = ?1 AND user_id = ?2',
    )
      .bind(c.req.param('id'), session.userId)
      .run();
    if (!result.meta.changes) {
      throw new HTTPException(404, {
        message: errorMessage(c, 'subjects.notFound'),
      });
    }
    return c.json({ ok: true });
  });
