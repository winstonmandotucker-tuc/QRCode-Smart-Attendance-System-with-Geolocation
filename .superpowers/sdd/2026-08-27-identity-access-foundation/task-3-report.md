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

## Quality-review follow-up

The three reported medium findings were reproduced and fixed. An adjacent provider-bypass found during follow-up review was also reproduced and fixed.

The legacy `/success` route was a forgeable claim because it rendered “Success!” without any server receipt. A direct-route integration test recorded RED against that behavior. `SuccessPage.jsx` was removed, and `/success` is now a compatibility alias for `Attendance`; direct visits show the incomplete-QR state, while the only success receipt remains Attendance's inline state after `mark_attendance` returns a real receipt.

Pending and denied pages had no way to recover after administrator action and no safe account-exit control. Four new component cases recorded RED at 17/21. The shared state component now supports one labelled retry action and one sign-out action. Pending lecturers and denied users receive `Check again` backed by `refresh` and `Sign out` backed by the centralized provider. RPC-error states show exactly one `Try again` and one `Sign out`; loading states show neither, so stale sessions and duplicate actions are not exposed. The focused suite passed 21/21 after implementation.

The original singleton browser router could not be integration-tested. A new suite recorded RED at 0/12 because the desired router factory was missing. Route definitions and `createAppRouter` now live in `src/appRouter.jsx`; production still uses `createBrowserRouter`, while tests inject `createMemoryRouter`. `App` accepts an injected router/client but always mounts `AccessProvider` above `RouterProvider`. The real integration suite covers allowed and disallowed roles for `/admin`, `/admin/people`, `/lecturer`, `/classDetails`, `/classSchedule`, `/previousClass`, and `/student`; it also covers both account pages, public `/attendance`, safe `/success`, and unresolved-provider suppression of protected children. Supabase alone is doubled at the external boundary. A narrow test-only `Request` adapter handles the jsdom/Node `AbortSignal` realm mismatch during React Router data-router redirects.

Follow-up review found that the transitional `ClassDetails` logout still bypassed the provider through the singleton Supabase client. A real-App test separated the injected provider client from the singleton client and recorded RED at 12/13: clicking logout called only the singleton and navigated to the public landing page. `useLogout` now consumes `useAccess().signOut()`. The provider clears its local user/access snapshot before awaiting the network call, so even a failed network sign-out returns the protected route to login without retaining authorized UI. The focused App suite passed 13/13 afterward.

Follow-up verification:

- Focused access decisions: 7/7 passed.
- Focused access-state and App-routing suites: 34/34 passed.
- Full Node suite: 26/26 passed.
- Full Vitest suite: 5 files, 63/63 passed.
- ESLint: exit 0 with no warnings.
- Vite production build: exit 0 with the existing chunk-size warning.
- `git diff --check`: exit 0.
