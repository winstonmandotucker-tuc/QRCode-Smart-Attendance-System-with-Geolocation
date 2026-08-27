# Task 3 report — role- and status-aware routing

## Implementation

Added `AccessRoute` as the single protected-route boundary. It consumes only the centralized `useAccess()` snapshot and Task 2 access decisions. Loading and authorization errors never mount protected children; errors expose a user-safe retry; anonymous users are redirected to lecturer login with only the local pathname stored as return intent; active allowed roles render; active wrong roles return to their own workspace; pending lecturers enter review; and suspended, rejected, missing, or malformed authorization fails closed.

Added shared accessible access-state presentations for loading, RPC failure, and denial. The pending page renders only for an authenticated pending lecturer. Active users who visit account-state URLs return to their own workspace, anonymous account-state visits go to login without preserving those transitional URLs, and denied/malformed states render a stable denial page instead of navigating to themselves.

`App.jsx` now mounts `RouterProvider` beneath `AccessProvider` and applies explicit role guards to `/admin`, `/admin/people`, `/lecturer`, `/classSchedule`, `/previousClass`, and `/student`. The public `/attendance` transition route is unchanged. `/classDetails` remains as a guarded lecturer alias so the current login flow remains usable until Task 5 replaces its post-login behavior. Future admin and student screens use truthful protected placeholders; Tasks 6 and 7 own their final pages. The session-only `ProtectedRoute` and all of its callers were removed.

## TDD evidence

- Initial RED: `pnpm vitest run test/access-components.test.jsx` failed before collection because `src/component/AccessRoute.jsx` did not exist.
- Initial GREEN: after the minimum guard, state pages, and routing implementation, the focused suite passed 14/14.
- Redirect-loop mutation RED: self-review added one wrong-role/current-home case and one malformed-active denied-page case. The focused suite passed 14/16; both regressions failed with an empty rendered tree because React Router was navigating to the current URL.
- Redirect-loop GREEN: comparing destinations before navigation made both cases fail closed, and the focused suite passed 16/16.

The tests exercise rendered router outcomes through `MemoryRouter`. `useAccess` is mocked only at the provider boundary, while the real guard, access decisions, account pages, `Navigate`, and user-visible state components remain under test.

## Verification

- `node --test test/access.test.js`: 7/7 passed.
- `pnpm vitest run test/access-components.test.jsx`: 16/16 passed.
- `node --test test/*.test.js`: 26/26 passed.
- `pnpm vitest run`: 4 files, 45/45 passed.
- `pnpm test`: 26/26 Node and 45/45 Vitest tests passed.
- `pnpm lint`: exit 0 with no warnings.
- `pnpm build`: exit 0; the pre-existing minified chunk-size warning remains.
- `git diff --check`: exit 0.
- `rg -n "ProtectedRoute" src test`: no remaining imports or references.

## Self-review

Checked every Task 3 route and state against the plan: unresolved state, anonymous intent, allowed active role, active wrong role, pending lecturer, suspended/rejected status, malformed provider denial, safe retry, role-home redirects, provider composition, public attendance continuity, and legacy lecturer routes. Mutation coverage includes stale access during loading and both forms of same-path redirect loop. Error UI does not expose the backend error string.

No local or session storage was added, no authorization rule was duplicated outside the Task 2 decisions, and no backend permission was treated as a frontend concern. `ProtectedRoute` was deleted only after its imports were removed.

## Concerns

The login page does not consume its preserved `location.state.from` yet; that role-aware post-login behavior belongs to Task 5. Administrator and student routes intentionally contain protected placeholders until Tasks 6 and 7. No live Supabase browser session was exercised, and Task 1's disposable-database verification remains a mandatory pre-deploy gate. The production build continues to report the existing bundle-size warning.
