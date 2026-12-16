import { zValidator as zv } from '@hono/zod-validator';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';
import { errorMessage } from './i18n';

/**
 * Wrapper following the documented @hono/zod-validator pattern: validation
 * failures become HTTPException(400), handled by the global app.onError.
 */
export function jsonValidator<T extends z.ZodType>(schema: T) {
  return zv('json', schema, (result, c) => {
    if (!result.success) {
      throw new HTTPException(400, {
        message: errorMessage(c, 'validation.invalidData'),
        cause: result.error,
      });
    }
  });
}
