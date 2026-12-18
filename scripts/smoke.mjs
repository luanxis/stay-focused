const base = process.env.SMOKE_BASE_URL ?? 'http://localhost:8787';

let failures = 0;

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

async function getJson(path, headers = {}) {
  const res = await fetch(`${base}${path}`, { headers });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function postJson(path, body = {}) {
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

await check('GET /api/health', async () => {
  const { status, body } = await getJson('/api/health');
  assert(status === 200 && body.ok === true, `expected 200 ok, got ${status}`);
});

await check('GET /api/config', async () => {
  const { status, body } = await getJson('/api/config');
  assert(
    status === 200 &&
      typeof body.registrationOpen === 'boolean' &&
      body.publicRegistration === false,
    `got ${status} ${JSON.stringify(body)}`,
  );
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

await check('DELETE /api/sessions/:id without auth -> 401', async () => {
  const res = await fetch(`${base}/api/sessions/some-session-id`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
  });
  assert(res.status === 401, `expected 401, got ${res.status}`);
});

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
  const res = await fetch(`${base}/api/active-timer`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      originDeviceId: 'smoke-device',
      snapshot: validSnapshot,
    }),
  });
  assert(res.status === 401, `expected 401, got ${res.status}`);
});

await check('GET /api/subjects without auth -> 401', async () => {
  const { status } = await getJson('/api/subjects');
  assert(status === 401, `expected 401, got ${status}`);
});

await check('POST /api/subjects without auth -> 401', async () => {
  const { status } = await postJson('/api/subjects', { name: 'Smoke' });
  assert(status === 401, `expected 401, got ${status}`);
});

await check('DELETE /api/subjects/:id without auth -> 401', async () => {
  const res = await fetch(`${base}/api/subjects/some-subject-id`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
  });
  assert(res.status === 401, `expected 401, got ${res.status}`);
});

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

await check('POST /api/auth/login/options generates challenge', async () => {
  const { status, body } = await postJson('/api/auth/login/options');
  assert(status === 200 && typeof body.challenge === 'string', `got ${status}`);
  assert(body.rpId === 'localhost', `unexpected rpId: ${body.rpId}`);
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
  const res = await fetch(`${base}/api/auth/login/options`, { method: 'POST' });
  assert(res.status === 415, `expected 415, got ${res.status}`);
});

await check('POST oversized passkey response -> 413', async () => {
  const res = await fetch(`${base}/api/auth/login/verify`, {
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
