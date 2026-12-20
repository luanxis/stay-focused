import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { generateUserID, isoBase64URL } from '@simplewebauthn/server/helpers';
import {
  generateRecoveryCodes,
  isoAfterMs,
  normalizeRecoveryCode,
  nowIso,
  randomToken,
  sha256Hex,
  trimPadding,
} from '../lib/crypto';
import {
  countUsers,
  getCredentialById,
  getUserById,
  listCredentials,
  parseTransports,
  type ChallengeRow,
} from '../lib/db';
import {
  enforceRateLimit,
  expectedOrigins,
  clientIp,
  isPublicRegistration,
} from '../lib/http';
import { defaultDisplayName, errorMessage } from '../lib/i18n';
import {
  clearPreauthCookie,
  createSession,
  destroySession,
  getPreauthToken,
  getSessionInfo,
  requireFullSession,
  setPreauthCookie,
} from '../lib/session';
import { jsonValidator } from '../lib/validator';

const CHALLENGE_TTL_MS = 5 * 60 * 1000;

const registerOptionsSchema = z.object({
  displayName: z.string().trim().min(1).max(64).optional(),
});

const emptySchema = z.object({}).strict();

const registrationResponseSchema = z
  .object({
    id: z.string().min(1),
    rawId: z.string().min(1),
    response: z
      .object({
        clientDataJSON: z.string().min(1),
        attestationObject: z.string().min(1),
        transports: z.array(z.string()).optional(),
      })
      .passthrough(),
    type: z.string(),
  })
  .passthrough();

const authenticationResponseSchema = z
  .object({
    id: z.string().min(1),
    rawId: z.string().min(1),
    response: z
      .object({
        clientDataJSON: z.string().min(1),
        authenticatorData: z.string().min(1),
        signature: z.string().min(1),
        userHandle: z.string().nullable().optional(),
      })
      .passthrough(),
    type: z.string(),
  })
  .passthrough();

const recoveryVerifySchema = z.object({
  code: z.string().trim().min(4).max(64),
});

type AppContext = Context<{ Bindings: CloudflareBindings }>;

// Challenge helpers: the value lives server-side (D1), bound to the flow by an
// httpOnly pre-auth cookie; consumption is atomic (DELETE ... RETURNING) = single use.
async function startChallenge(
  c: AppContext,
  type: 'register' | 'login',
  challenge: string,
  userId: string | null,
  displayName: string | null,
): Promise<void> {
  const preauth = randomToken(32);
  const preauthHash = await sha256Hex(preauth);
  const now = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO challenges (preauth_hash, challenge, type, user_id, display_name, expires_at, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
  )
    .bind(preauthHash, challenge, type, userId, displayName, isoAfterMs(CHALLENGE_TTL_MS), now)
    .run();
  setPreauthCookie(c, type, preauth);
}

async function consumeChallenge(
  c: AppContext,
  type: 'register' | 'login',
): Promise<ChallengeRow> {
  const token = getPreauthToken(c, type);
  clearPreauthCookie(c, type);
  if (!token) {
    throw new HTTPException(400, {
      message: errorMessage(c, 'auth.challengeMissing'),
    });
  }
  const preauthHash = await sha256Hex(token);
  const row = await c.env.DB.prepare(
    `DELETE FROM challenges
     WHERE preauth_hash = ?1 AND type = ?2 AND expires_at > ?3
     RETURNING preauth_hash, challenge, type, user_id, display_name, expires_at, created_at`,
  )
    .bind(preauthHash, type, nowIso())
    .first<ChallengeRow>();
  if (!row) {
    throw new HTTPException(400, {
      message: errorMessage(c, 'auth.challengeExpiredOrUsed'),
    });
  }
  return row;
}

function credentialInsert(
  env: CloudflareBindings,
  args: {
    credentialId: string;
    userId: string;
    publicKeyBase64Url: string;
    counter: number;
    transports: string[];
    deviceType: string | null;
    backedUp: boolean;
    aaguid: string | null;
    fmt: string | null;
  },
): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO credentials
       (credential_id, user_id, public_key, counter, transports, device_name,
        device_type, backed_up, aaguid, fmt, created_at, last_used_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`,
  ).bind(
    args.credentialId,
    args.userId,
    args.publicKeyBase64Url,
    args.counter,
    JSON.stringify(args.transports),
    `Passkey ${nowIso().slice(0, 10)}`,
    args.deviceType,
    args.backedUp ? 1 : 0,
    args.aaguid,
    args.fmt,
    nowIso(),
    nowIso(),
  );
}

export const authRoutes = new Hono<{ Bindings: CloudflareBindings }>()
  // ---------- Registration (account bootstrap OR new passkey while logged in) ----------
  .post('/register/options', jsonValidator(registerOptionsSchema), async (c) => {
    await enforceRateLimit(c, `register-options:${clientIp(c)}`);
    const { displayName } = c.req.valid('json');
    const session = await getSessionInfo(c);

    let userIdBytes: Uint8Array<ArrayBuffer>;
    let userIdText: string;
    let userName: string;
    let pendingDisplayName: string | null = null;
    let excludeCredentials: { id: string; transports?: string[] }[] = [];

    if (session) {
      // Add passkey: full or recovery session (recovery is promoted on verify).
      userIdText = session.userId;
      userIdBytes = isoBase64URL.toBuffer(userIdText);
      userName = session.displayName;
      const existing = await listCredentials(c.env.DB, userIdText);
      excludeCredentials = existing.map((cred) => ({
        id: cred.credential_id,
        transports: parseTransports(cred.transports),
      }));
    } else {
      // Single-user by default: anonymous sign-up only for the first account,
      // unless PUBLIC_REGISTRATION=true opens registration to everyone.
      if (!isPublicRegistration(c) && (await countUsers(c.env.DB)) > 0) {
        throw new HTTPException(403, {
          message: errorMessage(c, 'auth.registrationClosed'),
        });
      }
      const name = displayName ?? defaultDisplayName(c);
      userIdBytes = await generateUserID();
      userIdText = isoBase64URL.fromBuffer(userIdBytes);
      userName = name;
      pendingDisplayName = name;
    }

    const options = await generateRegistrationOptions({
      rpName: c.env.RP_NAME,
      rpID: c.env.RP_ID,
      userName,
      userDisplayName: userName,
      userID: userIdBytes,
      timeout: 60_000,
      attestationType: 'none',
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'required',
      },
      // Adding a passkey from an existing session should target this device's
      // own authenticator (Windows Hello, Touch ID, ...) rather than a roaming one.
      ...(session ? ({ preferredAuthenticatorType: 'localDevice' } as const) : {}),
      excludeCredentials,
    });

    await startChallenge(c, 'register', options.challenge, userIdText, pendingDisplayName);
    return c.json(options);
  })
  .post('/register/verify', jsonValidator(registrationResponseSchema), async (c) => {
    await enforceRateLimit(c, `register-verify:${clientIp(c)}`);
    const body = c.req.valid('json') as unknown as RegistrationResponseJSON;
    const challenge = await consumeChallenge(c, 'register');
    if (!challenge.user_id) {
      throw new HTTPException(400, {
        message: errorMessage(c, 'auth.challengeInvalid'),
      });
    }

    const existingUser = await getUserById(c.env.DB, challenge.user_id);
    const session = await getSessionInfo(c);
    if (existingUser && (!session || session.userId !== challenge.user_id)) {
      throw new HTTPException(403, {
        message: errorMessage(c, 'auth.sessionRequiredToAddPasskey'),
      });
    }

    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: body,
        expectedChallenge: challenge.challenge,
        expectedOrigin: expectedOrigins(c),
        expectedRPID: c.env.RP_ID,
        requireUserVerification: true,
      });
    } catch (err) {
      throw new HTTPException(400, {
        message: errorMessage(c, 'auth.verificationFailed'),
        cause: err,
      });
    }
    if (!verification.verified || !verification.registrationInfo) {
      throw new HTTPException(400, {
        message: errorMessage(c, 'auth.verificationFailed'),
      });
    }

    const info = verification.registrationInfo;
    const already = await getCredentialById(c.env.DB, info.credential.id);
    if (already) {
      throw new HTTPException(409, {
        message: errorMessage(c, 'auth.credentialAlreadyRegistered'),
      });
    }

    const credentialStmt = credentialInsert(c.env, {
      credentialId: info.credential.id,
      userId: challenge.user_id,
      publicKeyBase64Url: isoBase64URL.fromBuffer(info.credential.publicKey),
      counter: info.credential.counter,
      transports: info.credential.transports ?? [],
      deviceType: info.credentialDeviceType,
      backedUp: info.credentialBackedUp,
      aaguid: info.aaguid,
      fmt: info.fmt,
    });

    if (!existingUser) {
      // Bootstrap: the first account is always allowed; further anonymous
      // sign-ups only when PUBLIC_REGISTRATION=true. The guard lives in SQL so
      // two concurrent verifies cannot both create an account.
      const now = nowIso();
      const inserted = await c.env.DB.prepare(
        `INSERT INTO users (user_id, display_name, created_at, last_login_at)
         SELECT ?1, ?2, ?3, ?4
         WHERE ?5 = 1 OR NOT EXISTS (SELECT 1 FROM users)`,
      )
        .bind(
          challenge.user_id,
          challenge.display_name ?? defaultDisplayName(c),
          now,
          now,
          isPublicRegistration(c) ? 1 : 0,
        )
        .run();
      if (!inserted.meta.changes) {
        throw new HTTPException(403, {
          message: errorMessage(c, 'auth.registrationClosed'),
        });
      }
      const { codes, hashes } = await generateRecoveryCodes(10);
      await c.env.DB.batch([
        credentialStmt,
        ...hashes.map((hash) =>
          c.env.DB.prepare(
            'INSERT INTO recovery_codes (id, user_id, code_hash, created_at) VALUES (?1, ?2, ?3, ?4)',
          ).bind(crypto.randomUUID(), challenge.user_id, hash, now),
        ),
      ]);
      await createSession(c, challenge.user_id, 'full');
      return c.json({ verified: true, bootstrapped: true, recoveryCodes: codes });
    }

    await credentialStmt.run();
    let promoted = false;
    if (session!.scope === 'recovery') {
      // Promote recovery -> full by rotating the token: the short-lived
      // restricted session is deleted and a fresh 30-day full session is
      // issued (the cookie is re-emitted with the new token).
      await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1')
        .bind(session!.tokenHash)
        .run();
      await createSession(c, session!.userId, 'full', 'login');
      promoted = true;
    }
    return c.json({ verified: true, bootstrapped: false, promoted });
  })
  // ---------- Login usernameless ----------
  .post('/login/options', jsonValidator(emptySchema), async (c) => {
    await enforceRateLimit(c, `login-options:${clientIp(c)}`);
    const options = await generateAuthenticationOptions({
      rpID: c.env.RP_ID,
      timeout: 60_000,
      userVerification: 'required',
      // No allowCredentials: the browser presents discoverable passkeys.
    });
    await startChallenge(c, 'login', options.challenge, null, null);
    return c.json(options);
  })
  .post('/login/verify', jsonValidator(authenticationResponseSchema), async (c) => {
    await enforceRateLimit(c, `login-verify:${clientIp(c)}`);
    const body = c.req.valid('json') as unknown as AuthenticationResponseJSON;
    const challenge = await consumeChallenge(c, 'login');

    const credentialId = trimPadding(body.id);
    const cred = await getCredentialById(c.env.DB, credentialId);
    if (!cred) {
      throw new HTTPException(400, {
        message: errorMessage(c, 'auth.credentialNotRegistered'),
      });
    }

    const handle = body.response.userHandle;
    if (handle) {
      let decoded: string;
      try {
        decoded = isoBase64URL.fromBuffer(isoBase64URL.toBuffer(handle));
      } catch {
        // Malformed userHandle: treat as an authentication failure, never 500.
        throw new HTTPException(401, {
          message: errorMessage(c, 'auth.credentialBelongsToAnotherAccount'),
        });
      }
      if (decoded !== trimPadding(cred.user_id)) {
        throw new HTTPException(401, {
          message: errorMessage(c, 'auth.credentialBelongsToAnotherAccount'),
        });
      }
    }

    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response: body,
        expectedChallenge: challenge.challenge,
        expectedOrigin: expectedOrigins(c),
        expectedRPID: c.env.RP_ID,
        credential: {
          id: cred.credential_id,
          publicKey: isoBase64URL.toBuffer(cred.public_key),
          counter: cred.counter,
          transports: parseTransports(cred.transports),
        },
        requireUserVerification: true,
      });
    } catch (err) {
      throw new HTTPException(400, {
        message: errorMessage(c, 'auth.verificationFailed'),
        cause: err,
      });
    }
    if (!verification.verified) {
      throw new HTTPException(401, {
        message: errorMessage(c, 'auth.signatureInvalid'),
      });
    }

    const now = nowIso();
    const { authenticationInfo } = verification;
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE credentials
         SET counter = ?1, device_type = ?2, backed_up = ?3, last_used_at = ?4
         WHERE credential_id = ?5`,
      ).bind(
        authenticationInfo.newCounter,
        authenticationInfo.credentialDeviceType,
        authenticationInfo.credentialBackedUp ? 1 : 0,
        now,
        cred.credential_id,
      ),
      c.env.DB.prepare('UPDATE users SET last_login_at = ?1 WHERE user_id = ?2')
        .bind(now, cred.user_id),
    ]);

    await createSession(c, cred.user_id, 'full');
    return c.json({ verified: true });
  })
  // ---------- Backup-code recovery -> restricted session ----------
  .post('/recovery/verify', jsonValidator(recoveryVerifySchema), async (c) => {
    await enforceRateLimit(c, `recovery:${clientIp(c)}`);
    const { code } = c.req.valid('json');
    const hash = await sha256Hex(normalizeRecoveryCode(code));
    const row = await c.env.DB.prepare(
      `UPDATE recovery_codes SET used_at = ?1
       WHERE code_hash = ?2 AND used_at IS NULL
       RETURNING id, user_id`,
    )
      .bind(nowIso(), hash)
      .first<{ id: string; user_id: string }>();
    if (!row) {
      throw new HTTPException(401, {
        message: errorMessage(c, 'recovery.invalidOrUsed'),
      });
    }
    await createSession(c, row.user_id, 'recovery', 'recovery');
    return c.json({ verified: true, scope: 'recovery' });
  })
  .post('/recovery-codes/regenerate', jsonValidator(emptySchema), async (c) => {
    const session = await requireFullSession(c);
    const { codes, hashes } = await generateRecoveryCodes(10);
    const now = nowIso();
    await c.env.DB.batch([
      c.env.DB.prepare(
        'DELETE FROM recovery_codes WHERE user_id = ?1 AND used_at IS NULL',
      ).bind(session.userId),
      ...hashes.map((hash) =>
        c.env.DB.prepare(
          'INSERT INTO recovery_codes (id, user_id, code_hash, created_at) VALUES (?1, ?2, ?3, ?4)',
        ).bind(crypto.randomUUID(), session.userId, hash, now),
      ),
    ]);
    return c.json({ recoveryCodes: codes });
  })
  // ---------- Logout ----------
  .post('/logout', async (c) => {
    await destroySession(c);
    clearPreauthCookie(c, 'register');
    clearPreauthCookie(c, 'login');
    return c.json({ ok: true });
  });
