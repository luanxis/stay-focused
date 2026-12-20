import { describe, expect, it } from 'vitest';
import {
  generateDeviceEnrollmentCode,
  generateRecoveryCodes,
  normalizeRecoveryCode,
  sha256Hex,
} from './crypto';

// Mirrors the alphabet in crypto.ts: no I, L, O, 0 or 1 (easy to misread).
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function expectUnambiguous(code: string): void {
  for (const ch of code) {
    if (ch === '-') continue;
    expect(RECOVERY_ALPHABET).toContain(ch);
  }
}

describe('normalizeRecoveryCode', () => {
  it('uppercases and strips separators', () => {
    expect(normalizeRecoveryCode('abcd-efgh-jkmn-pqrs')).toBe('ABCDEFGHJKMNPQRS');
    expect(normalizeRecoveryCode(' ab cd ')).toBe('ABCD');
  });

  it('keeps digits and drops punctuation/whitespace', () => {
    expect(normalizeRecoveryCode('a1b2-c3d4')).toBe('A1B2C3D4');
    expect(normalizeRecoveryCode('AB.CD_EF/GH')).toBe('ABCDEFGH');
  });

  it('returns an empty string for empty or separator-only input', () => {
    expect(normalizeRecoveryCode('')).toBe('');
    expect(normalizeRecoveryCode(' - - ')).toBe('');
  });
});

describe('generateRecoveryCodes', () => {
  it('generates 10 unique XXXX-XXXX-XXXX-XXXX codes by default', async () => {
    const { codes, hashes } = await generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(hashes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    expect(new Set(hashes).size).toBe(10);
    for (const code of codes) {
      expect(code).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
      expectUnambiguous(code);
    }
  });

  it('hashes sha256(normalize(code)), so a typed code matches its stored hash', async () => {
    const { codes, hashes } = await generateRecoveryCodes(3);
    expect(codes).toHaveLength(3);
    for (const [i, code] of codes.entries()) {
      expect(hashes[i]).toMatch(/^[0-9a-f]{64}$/);
      expect(hashes[i]).toBe(await sha256Hex(normalizeRecoveryCode(code)));
      // Case and separators do not matter when the user types the code back.
      expect(hashes[i]).toBe(
        await sha256Hex(normalizeRecoveryCode(code.toLowerCase().replace(/-/g, ' '))),
      );
    }
  });

  it('honours a custom count', async () => {
    const { codes } = await generateRecoveryCodes(2);
    expect(codes).toHaveLength(2);
  });
});

describe('generateDeviceEnrollmentCode', () => {
  it('generates 12 unambiguous chars in 3 groups with a matching hash', async () => {
    const { code, hash } = await generateDeviceEnrollmentCode();
    expect(code).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){2}$/);
    expect(code.replace(/-/g, '')).toHaveLength(12);
    expectUnambiguous(code);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(await sha256Hex(normalizeRecoveryCode(code)));
  });

  it('generates a different code on each call', async () => {
    const first = await generateDeviceEnrollmentCode();
    const second = await generateDeviceEnrollmentCode();
    expect(first.code).not.toBe(second.code);
    expect(first.hash).not.toBe(second.hash);
  });
});

describe('sha256Hex', () => {
  it('hashes the empty string', async () => {
    expect(await sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  it('hashes a known string', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('accepts bytes and yields the same digest as the equivalent string', async () => {
    const bytes = new TextEncoder().encode('abc');
    expect(await sha256Hex(bytes)).toBe(await sha256Hex('abc'));
  });
});
