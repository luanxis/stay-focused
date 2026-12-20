// API smoke tests against an already running worker (this script never
// starts a server): `npm run dev:worker` (or `npm run preview`).
//
// Environment:
//   SMOKE_BASE_URL            worker origin (default http://localhost:8787)
//   SMOKE_EXPECT_RP_ID        expected WebAuthn RP ID (default: /api/health rpId)
//   SMOKE_PUBLIC_REGISTRATION 'true'/'false' to assert /api/config; unset only checks boolean
//   SMOKE_TIMEOUT_MS          per-request timeout (default 10000)
const base = process.env.SMOKE_BASE_URL ?? 'http://localhost:8787';
const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS ?? 10_000);
const publicRegistrationOverride = process.env.SMOKE_PUBLIC_REGISTRATION;

if (
  publicRegistrationOverride !== undefined &&
  !['true', 'false'].includes(publicRegistrationOverride)
) {
  console.error("SMOKE_PUBLIC_REGISTRATION must be 'true' or 'false'");
  process.exit(2);
}

let failures = 0;
// RP ID is environment specific: SMOKE_EXPECT_RP_ID wins, otherwise the value
// reported by /api/health is used. Never hardcode 'localhost'.
let expectedRpId = process.env.SMOKE_EXPECT_RP_ID ?? null;

async function check(name, fn) {
  try {
    await fn();
    console.log(`ok - ${name}`);
  } catch (err) {
    failures += 1;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function fetchWithTimeout(path, init = {}) {
  return fetch(`${base}${path}`, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function getJson(path, headers = {}) {
  const res = await fetchWithTimeout(path, { headers });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

// Non-GET requests must always carry application/json: the API middleware
// rejects anything else with 415 before routing.
async function sendJson(method, path, body) {
  const init = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetchWithTimeout(path, init);
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

const postJson = (path, body = {}) => sendJson('POST', path, body);

async function expect401(name, method, path, body) {
  await check(name, async () => {
    const { status, body: resBody } = await sendJson(method, path, body);
    assert(status === 401, `expected 401, got ${status} ${JSON.stringify(resBody)}`);
  });
}

await check('GET /api/health', async () => {
  const { status, body } = await getJson('/api/health');
  assert(status === 200 && body.ok === true, `expected 200 ok, got ${status}`);
  assert(
    typeof body.rpId === 'string' && body.rpId.length > 0,
    `health must report rpId, got ${JSON.stringify(body.rpId)}`,
  );
  expectedRpId ??= body.rpId;
});

await check('GET /api/config', async () => {
  const { status, body } = await getJson('/api/config');
  assert(status === 200, `expected 200, got ${status}`);
  assert(
    typeof body.registrationOpen === 'boolean',
    `registrationOpen must be boolean, got ${JSON.stringify(body.registrationOpen)}`,
  );
  assert(
    typeof body.publicRegistration === 'boolean',
    `publicRegistration must be boolean, got ${JSON.stringify(body.publicRegistration)}`,
  );
  if (publicRegistrationOverride !== undefined) {
    const expected = publicRegistrationOverride === 'true';
    assert(
      body.publicRegistration === expected,
      `expected publicRegistration=${expected}, got ${body.publicRegistration}`,
    );
  }
});

await check('GET /api/me logged out', async () => {
  const { status, body } = await getJson('/api/me');
  assert(
    status === 200 && body.authenticated === false,
    `expected anonymous, got ${status} ${JSON.stringify(body)}`,
  );
});

await check('GET /api/sync/pull without auth -> 401 (en)', async () => {
  const { status, body } = await getJson('/api/sync/pull');
  assert(status === 401, `expected 401, got ${status}`);
  assert(body.error === 'Not authenticated', `expected English message, got ${body.error}`);
});

await check('GET /api/sync/pull without auth -> 401 (pt-BR)', async () => {
  const { status, body } = await getJson('/api/sync/pull', {
    'Accept-Language': 'pt-BR',
  });
  assert(status === 401, `expected 401, got ${status}`);
  assert(body.error === 'Não autenticado', `expected Portuguese message, got ${body.error}`);
});

await check('GET /api/sessions without auth -> 401', async () => {
  const { status } = await getJson('/api/sessions');
  assert(status === 401, `expected 401, got ${status}`);
});

await check('POST /api/sessions/revoke-others without auth -> 401', async () => {
  const { status } = await postJson('/api/sessions/revoke-others');
  assert(status === 401, `expected 401, got ${status}`);
});

await expect401(
  'DELETE /api/sessions/:id without auth -> 401',
  'DELETE',
  '/api/sessions/some-session-id',
);

await check('POST /api/device-enrollments without auth -> 401', async () => {
  const { status, body } = await postJson('/api/device-enrollments');
  assert(status === 401, `expected 401, got ${status}`);
  assert(body.error === 'Not authenticated', `expected English message, got ${body.error}`);
});

await check('POST /api/device-enrollments/redeem invalid code -> 401', async () => {
  const { status, body } = await postJson('/api/device-enrollments/redeem', {
    code: 'XXXX-XXXX-XXXX',
  });
  assert(status === 401, `expected 401, got ${status}`);
  assert(
    body.error === 'Invalid or expired device code.',
    `expected English message, got ${body.error}`,
  );
});

const validSnapshot = {
  phase: 'focus',
  durationSeconds: 1500,
  focusDurationSeconds: 1500,
  breakDurationSeconds: 300,
  intention: 'smoke',
  distractions: 0,
  segmentStartedAtEpoch: 1700000000000,
  elapsedBeforePauseSeconds: 0,
  status: 'running',
  createdAtEpoch: 1700000000000,
  updatedAtEpoch: 1700000000000,
};

await check('GET /api/active-timer without auth -> 401', async () => {
  const { status } = await getJson('/api/active-timer');
  assert(status === 401, `expected 401, got ${status}`);
});

await check('PUT /api/active-timer without auth -> 401', async () => {
  const { status } = await sendJson('PUT', '/api/active-timer', {
    originDeviceId: 'smoke-device',
    snapshot: validSnapshot,
  });
  assert(status === 401, `expected 401, got ${status}`);
});

await expect401(
  'DELETE /api/active-timer without auth -> 401',
  'DELETE',
  '/api/active-timer',
);

await check('GET /api/subjects without auth -> 401', async () => {
  const { status } = await getJson('/api/subjects');
  assert(status === 401, `expected 401, got ${status}`);
});

await check('POST /api/subjects without auth -> 401', async () => {
  const { status } = await postJson('/api/subjects', { name: 'Smoke' });
  assert(status === 401, `expected 401, got ${status}`);
});

await expect401(
  'PATCH /api/subjects/:id without auth -> 401',
  'PATCH',
  '/api/subjects/some-subject-id',
  { name: 'Smoke' },
);

await expect401(
  'DELETE /api/subjects/:id without auth -> 401',
  'DELETE',
  '/api/subjects/some-subject-id',
);

await check('GET /api/reviews without auth -> 401', async () => {
  const { status } = await getJson('/api/reviews');
  assert(status === 401, `expected 401, got ${status}`);
});

await check('POST /api/reviews without auth -> 401', async () => {
  const { status } = await postJson('/api/reviews', {
    grade: 'good',
    topic: 'smoke',
  });
  assert(status === 401, `expected 401, got ${status}`);
});

await check('POST /api/reviews/:id/complete without auth -> 401', async () => {
  const { status } = await postJson('/api/reviews/some-review-id/complete', {
    grade: 'good',
  });
  assert(status === 401, `expected 401, got ${status}`);
});

await expect401(
  'DELETE /api/reviews/:id without auth -> 401',
  'DELETE',
  '/api/reviews/some-review-id',
);

await expect401('GET /api/credentials without auth -> 401', 'GET', '/api/credentials');

await expect401(
  'PATCH /api/credentials/:id without auth -> 401',
  'PATCH',
  '/api/credentials/some-credential-id',
  { deviceName: 'Smoke' },
);

await expect401(
  'DELETE /api/credentials/:id without auth -> 401',
  'DELETE',
  '/api/credentials/some-credential-id',
);

const validPushSession = {
  id: '00000000-0000-4000-8000-000000000000',
  intention: 'smoke',
  plannedSeconds: 1500,
  actualSeconds: 1200,
  startedAt: '2026-01-01T10:00:00.000Z',
  endedAt: '2026-01-01T10:25:00.000Z',
  completed: true,
  distractions: 0,
  note: '',
  subjectId: null,
};

await check('POST /api/sync/push without auth -> 401', async () => {
  const { status } = await postJson('/api/sync/push', {
    sessions: [validPushSession],
  });
  assert(status === 401, `expected 401, got ${status}`);
});

await check('POST /api/auth/recovery/verify invalid code -> 401', async () => {
  const { status, body } = await postJson('/api/auth/recovery/verify', {
    code: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ',
  });
  assert(status === 401, `expected 401, got ${status}`);
  assert(
    body.error === 'Invalid or already used code.',
    `expected English message, got ${body.error}`,
  );
});

await expect401(
  'POST /api/auth/recovery-codes/regenerate without auth -> 401',
  'POST',
  '/api/auth/recovery-codes/regenerate',
  {},
);

// Logout is idempotent: with no session it still succeeds and clears cookies.
await check('POST /api/auth/logout anonymous -> 200', async () => {
  const { status, body } = await postJson('/api/auth/logout');
  assert(status === 200 && body.ok === true, `expected 200 ok, got ${status}`);
});

await check('POST /api/auth/login/options generates challenge', async () => {
  const { status, body } = await postJson('/api/auth/login/options');
  assert(status === 200 && typeof body.challenge === 'string', `got ${status}`);
  assert(
    expectedRpId !== null,
    'no expected RP ID available (health check failed and SMOKE_EXPECT_RP_ID is unset)',
  );
  assert(body.rpId === expectedRpId, `expected rpId ${expectedRpId}, got ${body.rpId}`);
});

await check('POST /api/auth/register/options (bootstrap or closed)', async () => {
  const { status, body } = await postJson('/api/auth/register/options', {
    displayName: 'Smoke',
  });
  assert(
    status === 200 || status === 403,
    `expected 200 (open bootstrap) or 403 (account exists), got ${status} ${JSON.stringify(body)}`,
  );
  if (status === 200) {
    assert(typeof body.challenge === 'string', 'missing challenge');
  }
});

await check('POST without application/json -> 415', async () => {
  const res = await fetchWithTimeout('/api/auth/login/options', { method: 'POST' });
  assert(res.status === 415, `expected 415, got ${res.status}`);
});

await check('POST oversized passkey response -> 413', async () => {
  const res = await fetchWithTimeout('/api/auth/login/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify('x'.repeat(17_000)),
  });
  assert(res.status === 413, `expected 413, got ${res.status}`);
});

if (failures > 0) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nSmoke OK');
