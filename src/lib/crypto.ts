import { isoBase64URL } from '@simplewebauthn/server/helpers';

export function nowIso(): string {
  return new Date().toISOString();
}

export function isoAfterMs(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

export function randomToken(bytes = 32): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return isoBase64URL.fromBuffer(arr);
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Alphabet without ambiguous characters (no I, L, O, 0, 1) for manual typing.
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomRecoverySegment(length: number): string {
  let out = '';
  while (out.length < length) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      // Rejection sampling: 248 is the largest multiple of 31 (alphabet size) <= 256.
      if (b < 248) out += RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length];
      if (out.length >= length) break;
    }
  }
  return out;
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function generateRecoveryCodes(
  count = 10,
): Promise<{ codes: string[]; hashes: string[] }> {
  const codes: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw =
      randomRecoverySegment(4) +
      randomRecoverySegment(4) +
      randomRecoverySegment(4) +
      randomRecoverySegment(4);
    const formatted = raw.match(/.{4}/g)!.join('-');
    codes.push(formatted);
    hashes.push(await sha256Hex(normalizeRecoveryCode(formatted)));
  }
  return { codes, hashes };
}

/** One pairing code for adding a new device (12 chars, grouped for typing). */
export async function generateDeviceEnrollmentCode(): Promise<{
  code: string;
  hash: string;
}> {
  const raw =
    randomRecoverySegment(4) + randomRecoverySegment(4) + randomRecoverySegment(4);
  const code = raw.match(/.{4}/g)!.join('-');
  return { code, hash: await sha256Hex(normalizeRecoveryCode(code)) };
}

export function trimPadding(value: string): string {
  return value.replace(/=+$/, '');
}
