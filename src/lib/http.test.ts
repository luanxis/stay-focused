import { describe, expect, it } from 'vitest';
import { expectedOrigins, isPublicRegistration } from './http';

type AppContext = Parameters<typeof expectedOrigins>[0];

/** Minimal fake context: these helpers only read c.env and c.req.header. */
function context(env: Record<string, unknown>): AppContext {
  return {
    env,
    req: { header: () => undefined },
  } as unknown as AppContext;
}

describe('expectedOrigins', () => {
  it('splits on commas and trims each origin', () => {
    expect(
      expectedOrigins(
        context({ EXPECTED_ORIGINS: ' http://localhost:5173 , https://app.example.com ' }),
      ),
    ).toEqual(['http://localhost:5173', 'https://app.example.com']);
  });

  it('filters out empty entries (trailing commas, blanks)', () => {
    expect(
      expectedOrigins(context({ EXPECTED_ORIGINS: 'http://a.test,,  ,http://b.test,' })),
    ).toEqual(['http://a.test', 'http://b.test']);
  });

  it('returns an empty list when unset or empty', () => {
    expect(expectedOrigins(context({}))).toEqual([]);
    expect(expectedOrigins(context({ EXPECTED_ORIGINS: '' }))).toEqual([]);
    expect(expectedOrigins(context({ EXPECTED_ORIGINS: '  ,  ' }))).toEqual([]);
  });
});

describe('isPublicRegistration', () => {
  it('accepts only the exact lowercase string "true"', () => {
    expect(isPublicRegistration(context({ PUBLIC_REGISTRATION: 'true' }))).toBe(true);
    expect(isPublicRegistration(context({ PUBLIC_REGISTRATION: 'TRUE' }))).toBe(false);
    expect(isPublicRegistration(context({ PUBLIC_REGISTRATION: 'True' }))).toBe(false);
    expect(isPublicRegistration(context({ PUBLIC_REGISTRATION: '1' }))).toBe(false);
  });

  it('is false when the value is "false" or absent', () => {
    expect(isPublicRegistration(context({ PUBLIC_REGISTRATION: 'false' }))).toBe(false);
    expect(isPublicRegistration(context({}))).toBe(false);
    expect(isPublicRegistration(context({ PUBLIC_REGISTRATION: '' }))).toBe(false);
  });
});
