import { describe, expect, it } from 'vitest';
import { defaultDisplayName, errorMessage, localeFromRequest } from './i18n';

type RequestLike = Parameters<typeof localeFromRequest>[0];

function request(acceptLanguage?: string): RequestLike {
  return { req: { header: () => acceptLanguage } };
}

describe('localeFromRequest', () => {
  it('maps pt-BR (and any pt-* variant) to pt-BR', () => {
    expect(localeFromRequest(request('pt-BR'))).toBe('pt-BR');
    expect(localeFromRequest(request('pt'))).toBe('pt-BR');
    expect(localeFromRequest(request('PT-br'))).toBe('pt-BR');
    expect(localeFromRequest(request('pt-PT,pt;q=0.9'))).toBe('pt-BR');
  });

  it('maps en and unknown languages to en', () => {
    expect(localeFromRequest(request('en'))).toBe('en');
    expect(localeFromRequest(request('en-US,en;q=0.9'))).toBe('en');
    expect(localeFromRequest(request('fr-FR'))).toBe('en');
  });

  it('defaults to en when the header is empty or missing', () => {
    expect(localeFromRequest(request(''))).toBe('en');
    expect(localeFromRequest(request(undefined))).toBe('en');
  });
});

describe('errorMessage', () => {
  it('returns English messages by default', () => {
    expect(errorMessage(request(undefined), 'session.required')).toBe('Not authenticated');
    expect(errorMessage(request('en'), 'server.internalError')).toBe(
      'Internal server error',
    );
  });

  it('returns Portuguese messages for pt-BR', () => {
    expect(errorMessage(request('pt-BR'), 'session.required')).toBe('Não autenticado');
    expect(errorMessage(request('pt-BR'), 'server.internalError')).toBe(
      'Erro interno do servidor',
    );
  });

  it('has a distinct, non-empty translation for both locales', () => {
    for (const key of [
      'session.required',
      'server.internalError',
      'recovery.invalidOrUsed',
      'auth.verificationFailed',
      'credentials.lastPasskeyNeedsCodes',
      'reviews.alreadyScheduled',
    ] as const) {
      const en = errorMessage(request('en'), key);
      const pt = errorMessage(request('pt-BR'), key);
      expect(en.length).toBeGreaterThan(0);
      expect(pt.length).toBeGreaterThan(0);
      expect(pt).not.toBe(en);
    }
  });
});

describe('defaultDisplayName', () => {
  it('is localized', () => {
    expect(defaultDisplayName(request('pt-BR'))).toBe('Usuário');
    expect(defaultDisplayName(request('en'))).toBe('User');
    expect(defaultDisplayName(request(undefined))).toBe('User');
  });
});
