# Task 2 report — centralized authenticated access state

## Implementation

Added one pure access-decision module with frozen `ACCESS_ROLES` and `ACCESS_STATUSES` arrays. `resolveAccessDestination(access)` sends anonymous callers to `/loginLecturer`, active known roles to their own workspaces, known-role pending accounts to `/account/pending`, and malformed, unknown-role, rejected, or suspended access to `/account/denied`. Role validity is established before status-specific routing. `canAccess({ access, roles })` returns true only for an active known role explicitly included by the caller.

Added an injectable `AccessProvider` backed by the existing Supabase client by default. It verifies identity with `auth.getUser()` and loads authoritative authorization only through `rpc('get_my_access')`; it never uses `getSession()` as the authorization decision. Its context exposes exactly `{ user, access, state, error, refresh, signOut }`, with `state` limited by implementation paths to `loading`, `anonymous`, `ready`, `denied`, or `error`.

Auth changes synchronously remove stale access and enter `loading`, then reload outside the auth callback. Request identifiers prevent slower superseded reads from restoring stale state. Cleanup unsubscribes from Supabase auth events and suppresses unmounted updates. Sign-out clears local user/access state before the network call and again after completion, including returned and thrown failures. The provider does not write tokens or authorization payloads to local or session storage.

`useAccess()` returns the stable context contract and throws `useAccess must be used within an AccessProvider` when used outside the provider.

## TDD evidence

- Pure-decision RED: `node --test test/access.test.js` failed with `ERR_MODULE_NOT_FOUND` for `src/auth/access.js`.
- Pure-decision GREEN: the same focused command passed 6/6 after the minimal decision module was added.
- Provider RED: `pnpm vitest run test/access-provider.test.jsx` failed because `src/auth/AccessProvider` did not exist.
- Provider GREEN: the focused provider suite passed 8/8 after the provider/hook implementation; expected React stderr from the outside-provider assertion was then locally suppressed so verification output remained clean.
- Refresh mutation check: after self-review, the public `refresh()` implementation was temporarily removed and a consumer test was added. The focused suite failed 1/9 because access remained `admin`; restoring the minimal callback made the suite pass 9/9.
- Spec-review regression RED: the missing/unknown-role precedence test made the focused access suite fail 1/7 because malformed pending access resolved to `/account/pending`. Moving role validation before every status-specific branch made the focused suite pass 7/7 while preserving valid-role destinations.

## Verification

- `node --test test/access.test.js`: 6/6 passed.
- `pnpm vitest run test/access-provider.test.jsx`: 9/9 passed.
- `pnpm test`: 25/25 Node tests and 16/16 Vitest tests passed.
- `pnpm lint`: exit 0 with no warnings.
- `pnpm build`: exit 0; Vite retained the pre-existing warning for a minified chunk larger than 500 kB.
- `git diff --check`: exit 0.
- Review scan found no `localStorage`, `sessionStorage`, or production `getSession()` use in `src/auth`.

### Spec-review follow-up verification

- Focused access decisions: 7/7 passed.
- Focused provider behavior: 9/9 passed.
- Full suite: 26/26 Node tests and 16/16 Vitest tests passed.
- ESLint, Vite build, and diff checks exited 0; the pre-existing Vite chunk-size warning remains.

## Files changed

- `src/auth/access.js`
- `src/auth/AccessProvider.jsx`
- `src/auth/useAccess.js`
- `test/access.test.js`
- `test/access-provider.test.jsx`
- `.superpowers/sdd/2026-08-27-identity-access-foundation/progress.md`
- `.superpowers/sdd/2026-08-27-identity-access-foundation/task-2-report.md`

## Self-review

Checked the implementation against every Task 2 state and boundary: known roles/statuses, anonymous and malformed destinations, active-role permission checks, authenticated and anonymous loads, absent access rows, returned/thrown errors, stale auth-event state, refresh, sign-out failure, overlapping requests, unmount cleanup, and hook misuse. Tests assert consumer-visible context state; Supabase is doubled only at the external client boundary with documented response shapes.

## Concerns

Task 2 is intentionally not wired into `App.jsx`; Task 3 owns provider composition and replacement of `ProtectedRoute`. No browser session against a live Supabase project was exercised in this task, so the disposable-database/live identity gate documented under Task 1 remains mandatory before deployment. The production build still emits the existing bundle-size warning.
