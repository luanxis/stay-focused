## Summary

<!-- What changed and why. Keep commits atomic and in Conventional Commits format. -->

## Verification

- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] `npm run smoke` (with `npm run dev:worker` running)
- [ ] UI checked on desktop and on a narrow mobile viewport (~390px), if applicable
- [ ] New UI/server strings exist in both pt-BR and en
- [ ] No secrets, tokens, or recovery codes included

## Manual QA (auth / sync / timer changes)

- [ ] Fresh DB: bootstrap the account with a passkey and save the backup codes
- [ ] Recovery: log out, recover with a backup code, register a new passkey
- [ ] Second device: mint a pairing code on device A, redeem it on device B, register device B's passkey
- [ ] Cross-device timer: start a timer on A, see it live on B, finish it and confirm the session syncs back
