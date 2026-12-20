# Contributing

Contributions are welcome. Stay Focused is a personal focus timer (PWA) with
passkey-only sign-in and device sync, built on Hono + SimpleWebAuthn v14 on
Cloudflare Workers with D1, and React + Vite on the front end.

## Setup

Prerequisites: Node 22+ (the version CI uses is Node 24).

```bash
npm install
npm run types            # regenerate worker-configuration.d.ts
npm run db:migrate:local # local D1 migrations
npm run dev              # Vite on :5173, Worker on :8787
```

Local development uses the `local` Wrangler environment (localhost RP ID,
local D1). Open <http://localhost:5173> and create the first account with a
passkey to bootstrap the single-user database.

## Before opening a PR

Run the same checks CI runs:

```bash
npm run typecheck
npm test
npm run build
npm run smoke            # needs `npm run dev:worker` running
```

For UI changes, also check the layout on desktop and on a narrow mobile
viewport (~390px, including the bottom navigation bar).

## Troubleshooting

- **Ports:** the dev setup uses `:5173` (Vite) and `:8787` (Wrangler/Miniflare).
  Stop the old process if `npm run dev` cannot bind them.
- **Use `localhost`, not `127.0.0.1`:** `EXPECTED_ORIGINS` lists
  `http://localhost:...`, so opening the app via `127.0.0.1` makes API calls
  fail the Origin allowlist.
- **Smoke tests cannot connect:** `npm run smoke` needs the worker already
  running (`npm run dev:worker` or `npm run preview`); it does not start one.
- **Reset the local database:** stop the worker, delete `.wrangler/state`, then
  run `npm run db:migrate:local` again.

## Conventions

- Code, comments, and commit messages are in English. UI strings exist in
  both pt-BR and en (`web/src/lib/i18n.ts`); server messages are in both
  locales in `src/lib/i18n.ts`. TypeScript enforces dictionary parity —
  keep both sides complete.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/)
  and are atomic by part, with a body explaining intent. Stage explicit
  paths only; never `git add .`.
- Never commit secrets. `.dev.vars` is local-only and git-ignored.
- Do not deploy production from your machine: production deploys happen
  through GitHub Actions on push to `main`. Open PRs against `main` instead.
- Preserve the invariants in the README "How it works" section (passkey
  challenges are single-use, sessions store only token hashes, recovery
  sessions are restricted, sync is append-only/idempotent, and no raw IPs
  or full User-Agent strings are stored).
- Keep the existing warm monochromatic theme and the responsive shell
  (desktop rail, mobile bottom navigation) unless the change is explicitly
  about redesigning them.

## Reporting bugs

Use the bug report template. Please do not include recovery codes, session
tokens, or other secrets in issues or screenshots. For vulnerabilities, see
[SECURITY.md](SECURITY.md).
