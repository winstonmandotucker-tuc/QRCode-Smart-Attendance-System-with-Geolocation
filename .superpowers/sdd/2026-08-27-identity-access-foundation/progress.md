# SDD ledger — plan: docs/superpowers/plans/2026-08-27-identity-access-foundation.md

Baseline: 10 Node tests and 7 Vitest tests pass in isolated worktree.

## Preflight dependency scan

| Tasks | Producer → consumer / self-consistency | Finding / ruling |
|---|---|---|
| 1 | Schema/RPC contracts → Tasks 2, 6, 7 | `get_my_access`, `get_admin_access_summary`, lecturer review, roster add are defined before consumers. Clean. |
| 1 | Task tests → migration implementation | Conflict: plan specifies source-text assertions, which violate the binding good-test rule because they do not execute behavior. Ruling: replace with `test/sql/identity_access_verification.sql`; run it before migration to observe missing-object failure, then after migration to verify catalogs, privileges, RLS, and unauthorized calls. Cost if wrong: less always-on offline coverage when Docker/Supabase is unavailable, offset by real database verification. |
| 2 → 3 | `useAccess`, `resolveAccessDestination`, `canAccess` → route guard | Signatures and states align. Clean. |
| 2 → 4 | `useAccess` → shell/user state | Task 4 consumes the provider contract without redefining it. Clean. |
| 2 → 5 | destination/refresh → login routing | Task 5 uses Task 2's authoritative access refresh. Clean. |
| 3 → 4 | role routes → authenticated shell | `/lecturer` and role guard are defined before lecturer home. Clean. |
| 3 → 6 | admin routes → admin pages | `/admin` and `/admin/people` exist before page implementation. Clean. |
| 3 → 7 | student routes → activation/home | `/student` is reserved before implementation. Clean. |
| 4 → 6 | `AppShell`/`StatCard` → admin UI | Shared visual primitives are ready before admin pages. Clean. |
| 5 → 6 | approval-aware auth → admin approval | Lecturer pending flow matches approval operation. Clean. |
| 1 → 7 | roster schema → student activation | Conflict: plan directs Task 7 to extend Task 1's already-applied migration. Ruling: Task 7 creates a new CLI-generated `student_account_activation` migration containing `activate_student_account(text)` and its grants/tests. Cost if wrong: one additional migration file, which is the desired immutable migration history. |
| 6 → 7 | `AdminPeople` → roster management | Task 7 extends the existing page/component boundary. Clean. |
| 1 | Internal task consistency | Bootstrap, role/status, audit, RLS, and summary RPC outputs match stated tests/consumers after the SQL-test ruling. |
| 2 | Internal task consistency | Pure decisions precede provider implementation; provider tests use dependency injection. Clean. |
| 3 | Internal task consistency | Guard tests cover every declared state and redirects. Clean. |
| 4 | Internal task consistency | Shell tests cover accessibility/responsiveness and lecturer data states. Clean. |
| 5 | Internal task consistency | Tests exercise destination changes and approval copy before implementation. Clean. |
| 6 | Internal task consistency | UI components have separated presentation/network ownership; summary RPC is already in Task 1. Clean. |
| 7 | Internal task consistency | Activation derives verified contact server-side. Apply new-migration ruling above. |
| 8 | Internal task consistency | Verification commands and manual role matrix match global constraints. Clean. |

## Task 1 — identity/access schema

- Status: implementation complete; database execution blocked by unavailable PostgreSQL/Supabase runtime.
- Added `supabase/migrations/20260827133243_identity_access_foundation.sql` and executable transactional verification at `test/sql/identity_access_verification.sql`.
- TDD evidence: verification SQL was authored before migration implementation. Observable database RED/GREEN could not run because no PostgreSQL client/server, container runtime, live database credentials, or usable Supabase CLI connection was available. CLI 2.115.0 package and direct-binary downloads timed out.
- Offline verification: Node 10/10 pass, Vitest 7/7 pass, ESLint exit 0, Vite build exit 0 with the pre-existing chunk-size warning, `git diff --check` exit 0.
- Deployment gate: apply to a disposable Supabase database and run the SQL verification with `ON_ERROR_STOP`; do not deploy before it passes.

### Spec-review security follow-up

- Root cause: the signup trigger gave pending users a legacy `lecturers` row, while `create_class_session()` authorized only on `auth.uid()` and its foreign key. The legacy class/attendance owner policies likewise checked ownership without authoritative role/status. `bootstrap_first_admin()` depended only on its function ACL.
- RED: `node --test test/migration-identity-access.test.js` reported 2 pass / 3 fail: missing active-lecturer guard, unreplaced legacy policies, and missing bootstrap caller check.
- Fix: `create_class_session()` now checks the authoritative active lecturer role before mutation; class read/update and attendance read owner policies also require it. The bootstrap function checks `session_user = 'postgres'` before locks or writes. Public bearer-token attendance functions remain intentionally token-authorized; identity administrator mutations already enforce active-admin status.
- GREEN: the focused Node contract passed 5/5. The executable SQL verification additionally covers pending lecturer denial and approved lecturer class creation.

### Database-verification gate follow-up

- RED/GREEN: `test/identity-db-verifier.test.js` initially failed 4/4 because the opt-in command, wrapper, and safety validation were absent; it passed 4/4 after implementation.
- Added `pnpm test:identity-db`, which executes the transactional SQL through `psql` only when `IDENTITY_TEST_DATABASE_URL` and `IDENTITY_DB_VERIFY_CONFIRM=identity-access-test-database` are explicit. Remote test databases require the second exact confirmation `IDENTITY_DB_VERIFY_ALLOW_REMOTE_TEST=identity-access-remote-test-database`; production-looking names are rejected, credentials stay out of process arguments, and ordinary `DATABASE_URL` is ignored.
- Expanded the SQL gate to assert catalog and actual-call denial for every protected RPC as `anon`; approved lecturer class creation; and suspended lecturer denial for class creation, class read/update, and attendance read.
- Mandatory pre-deploy gate: run the opt-in command against a disposable database after applying migrations. It has not run locally because `psql` and a disposable PostgreSQL/Supabase runtime remain unavailable.
- Final offline verification: Node 19/19 pass, Vitest 7/7 pass, ESLint exit 0, Vite build exit 0 with the existing chunk-size warning, and `git diff --check` exit 0.

## Task 2 — centralized access decisions/provider

- Status: implementation complete and locally verified.
- Added immutable role/status vocabulary plus fail-closed `resolveAccessDestination(access)` and `canAccess({ access, roles })` decisions in `src/auth/access.js`.
- Added the injectable `AccessProvider` and guarded `useAccess()` hook. The provider verifies the caller with `auth.getUser()`, loads only `rpc('get_my_access')`, exposes the planned six-value contract, clears stale access before auth-event reloads, invalidates overlapping requests, unsubscribes on cleanup, and clears local identity/access even when sign-out returns or throws an error. It does not write tokens or access data to browser storage.
- RED/GREEN: `test/access.test.js` first failed with `ERR_MODULE_NOT_FOUND` for `src/auth/access.js`, then passed 6/6. `test/access-provider.test.jsx` first failed to resolve `AccessProvider`, then passed 8/8 after implementation. Self-review identified that the public `refresh()` contract lacked direct mutation protection; with `refresh` temporarily absent, the new test failed 1/9 because access remained `admin`, then passed 9/9 after the minimal implementation was restored.
- Provider coverage: authenticated/active, anonymous, missing access row, RPC failure, authoritative `getUser()` instead of `getSession()`, auth-change stale-state clearing/reload, explicit refresh, failed sign-out clearing, subscription cleanup, and outside-provider developer error.
- Verification: focused Node access tests 6/6 pass; focused provider tests 9/9 pass; full Node tests 25/25 pass; full Vitest tests 16/16 pass; ESLint exit 0; Vite build exit 0 with the pre-existing chunk-size warning; `git diff --check` exit 0.
- Remaining integration boundary: Task 3 will mount the provider and replace legacy session-only route guards. Task 1's disposable-database verification remains a separate pre-deploy gate.

### Spec-review branch-order follow-up

- Root cause: `resolveAccessDestination` interpreted `status === 'pending'` before validating `role`, so malformed access such as `{ status: 'pending' }` or `{ role: 'owner', status: 'pending' }` reached the pending route instead of failing closed.
- RED: the focused access suite passed 6/7 and the new missing/unknown-role precedence test failed because it received `/account/pending` rather than `/account/denied`.
- Fix: known-role validation now occurs immediately after the explicit anonymous case and before pending, rejected, suspended, unknown, or active status routing. Valid active role homes and valid pending lecturer routing are unchanged.
- GREEN: the focused access suite passed 7/7. Final follow-up verification passed 26/26 Node tests and 16/16 Vitest tests; the provider-focused suite passed 9/9; ESLint, Vite build, and diff checks exited 0. The existing Vite chunk-size warning remains.

### Quality-review RPC contract follow-up

- Root cause: the provider selected the first RPC array element and treated every truthy value as authoritative access. It did not enforce one-row cardinality, caller ownership, a plain object, required fields, or known role/status values; a cross-user active-admin row or the first of multiple rows could therefore publish `ready` access and satisfy `canAccess`.
- RED: the expanded provider suite passed 12/19 and failed all seven invalid-contract cases. Multiple rows and a forged cross-user administrator row both published `ready` with administrator access allowed; malformed and unknown-vocabulary rows also published `ready`.
- Fix: RPC data is accepted only when it is an array containing exactly one ordinary object whose `user_id` matches the freshly verified Auth user, whose bounded `display_name` satisfies the database contract, and whose role/status are in the shared frozen vocabulary. Empty, multiple, cross-user, non-plain, malformed, and unknown rows publish `access: null` with `state: denied`.
- Boundary mutation RED/GREEN: with the two display-name bounds temporarily removed, the expanded suite passed 20/22 and failed only the one-character and 121-character rows; restoring the database-aligned bounds made it pass 22/22. The added non-array response case also remains denied.
- GREEN: the focused provider suite passed 22/22, including valid pending, suspended, and rejected rows plus auth-change stale-request protection.
- Final verification: focused access decisions 7/7, focused provider behavior 22/22, full Node tests 26/26, and full Vitest tests 29/29 passed. ESLint, Vite build, and diff checks exited 0; the pre-existing Vite chunk-size warning remains.

## Task 3 — role/status-aware routing

- Status: implementation complete and locally verified.
- Added `AccessRoute`, shared loading/error/denied access states, the authenticated pending-lecturer page, and a stable denied-account page. Protected content remains unmounted during unresolved or failed access checks.
- Replaced every `ProtectedRoute` caller with active-role guards, removed the session-only guard, mounted the application router beneath `AccessProvider`, and added the required admin, lecturer, student, pending, denied, and legacy-compatible routes. `/attendance` remains public; `/classDetails` remains as a guarded transition alias so the existing login flow stays deployable until Task 5.
- Safe redirects: anonymous protected-route intent preserves only the local pathname; account-state URLs do not become return intent. Active wrong-role users go to their role home, pending lecturers go to review, suspended/rejected/malformed access fails closed, and same-path destinations fall back to denial instead of looping.
- RED/GREEN: the initial focused component suite failed to resolve the missing `AccessRoute` module. After the minimal implementation it passed 14/14. Self-review then added two same-path redirect regressions; the suite passed 14/16 and failed both with empty rendered trees, then passed 16/16 after destination guards were added.
- Verification: focused access decisions 7/7; focused route/state components 16/16; full Node 26/26; full Vitest 45/45; combined `pnpm test` passed; ESLint, Vite build, and `git diff --check` exited 0. The existing Vite chunk-size warning remains.
- Remaining boundaries: administrator and student routes intentionally show protected placeholders until Tasks 6 and 7 supply their pages. Task 5 still owns consuming the preserved login intent and role-aware post-login navigation. Task 1's disposable-database verification remains a pre-deploy gate.

### Quality-review routing and recovery follow-up

- Root causes: the legacy public `/success` page asserted attendance success without receipt evidence; pending/denied pages exposed no refresh or provider-backed sign-out; and the singleton browser router prevented integration tests from exercising the real route matrix and provider composition.
- Success-route RED/GREEN: a direct-navigation integration test failed because `/success` rendered the unconditional `Success!` heading. The legacy page was removed and `/success` now renders `Attendance`, whose inline receipt exists only after the verified attendance RPC; direct navigation produces the safe incomplete-QR state.
- Account-action RED/GREEN: the expanded access-state suite passed 17/21 and failed the four missing refresh/sign-out cases. `AccessState` now renders one accessible action group, pending and denied pages expose `Check again` plus provider `signOut`, error states expose one retry plus sign-out, and loading exposes neither. The focused suite then passed 21/21.
- Router-integration RED/GREEN: the new App integration suite failed 12/12 because `createAppRouter` did not exist. Route definitions and the injectable factory moved to `src/appRouter.jsx`; `App` keeps production browser defaults while accepting router/client test seams and always composes `AccessProvider` above `RouterProvider`. The suite now passes 12/12 and covers allowed plus disallowed roles for every protected route, both account pages, public attendance, safe `/success`, and provider loading before protected content.
- Review-follow-up RED/GREEN: the transitional lecturer page still used the singleton Supabase logout hook. A real-App test failed 1/13 because the singleton signed out and the provider client remained untouched. `useLogout` now calls `useAccess().signOut()`, so local authorization clears even when network sign-out fails and the route guard returns to login. The focused App suite passed 13/13.
- Follow-up verification: focused routing/state suites 34/34; focused access decisions 7/7; full Node 26/26; full Vitest 63/63; ESLint and `git diff --check` exit 0; Vite build exit 0 with the existing chunk-size warning.

## Task 4 — Clear Academic shell and lecturer home

- Status: implementation complete; specification follow-up fixes locally verified.
- Added `AppShell`, `StatCard`, and `LecturerDashboard`, with skip navigation, one main landmark, role-specific navigation, current-page semantics, keyboard mobile drawer, provider-backed sign-out, responsive Clear Academic tokens, and reduced-motion/focus/44px target rules.
- `/lecturer` now provides loading, empty, error/retry, and populated RLS-backed class states. Its `classes` query contains no client-side owner identifier; PostgreSQL RLS remains responsible for scope. `/classDetails` redirects through its lecturer guard to `/lecturer`.
- Review follow-up: removed a duplicate empty-state action, excluded ended classes from “Today and upcoming,” and removed a redundant key handler so the native menu button cannot double-toggle on Enter/Space. Added regression coverage for past/upcoming filtering.
- Quality follow-up: converted the mobile drawer from an incomplete dialog into a labelled non-modal disclosure and removed nested button/link controls from both legacy back actions.
- Verification with the bundled Node runtime: focused shell 8/8; full Node 26/26; full Vitest 71/71; ESLint and Vite build passed; `git diff --check` passed. The existing bundle-size warning remains.

## Task 5 — approval-aware lecturer authentication

- Status: implementation complete and locally verified.
- Added normalized lecturer registration validation for full name, email, phone, 12-character password, and confirmation mismatch. Registration locks repeated submits, uses one live error summary plus field-linked messages, passes only normalized profile values to signup, and routes successful requests to an ephemeral pending-registration confirmation.
- Added a Clear Academic public/auth split layout using existing root assets (`/trackAS.png`, `/registerImg.jpg`, `/LoginLecturer.jpg`), responsive single-column behavior, meaningful brand alt text, decorative artwork alt text, 44px actions, and focus-visible styles.
- Login now signs in, calls the provider's authoritative `refresh()`, and routes only with the fresh server access row. Pending and denied statuses never consume a return intent. Active users can consume only exact allowlisted local role paths; external, malformed, unexpected, and wrong-role paths fall back to their role home. Return intent is never used for authorization.
- Provider `refresh()` now returns the freshly verified validated access row so auth pages do not read stale React state or call duplicate client RPCs. Login failures use a generic, non-enumerating message; unexpected registration failures remain user-safe.
- RED/GREEN: validation RED was observed as a missing-export failure before implementation. Auth-page RED was initially blocked by this host's signed Rollup native module; a temporary ad-hoc-signed bundled Node copy allowed Vitest to run. A subsequent return-intent regression test failed because `/lecturer/unexpected` was accepted; exact role-path allowlisting made it pass.
- Verification: focused auth/provider Vitest 35/35, Node validation 6/6, full `pnpm test` 28 Node + 84 Vitest, ESLint exit 0, `git diff --check` exit 0. `pnpm build` produced fresh `dist/index.html` and assets at 03:05 local time under the temporary bundled Node runtime; the terminal omitted Vite's normal final summary but the build process completed and emitted artifacts. Existing project build warning/output behavior remains otherwise unchanged.

## Task 6 — administrator dashboard and lecturer approval workflow

- Status: implementation complete and locally verified.
- Added the active-admin dashboard backed exclusively by `get_admin_access_summary()`, which accepts only one non-negative aggregate result and never downloads identity rows for browser-side counting. The administrator People view reads only lecturer names, roles, and account statuses through the existing RLS policy and calls only `review_lecturer(p_lecturer_id, p_approved, p_note)` for decisions.
- The approval/rejection dialog requires an explicit confirmation, caps and trims its optional note at 500 characters, disables all competing actions while the RPC is pending, gives only a safe failure message, updates the reviewed row locally only after RPC success, and restores focus to an appropriate surviving heading after a successful status change (or to the trigger after cancellation). No frontend role/status mutation or Auth metadata trust was added.
- Added Clear Academic administrator navigation, loading skeletons, empty guidance, retry controls, responsive card rows, status badges, and an aggregate-zero state. `/admin` and `/admin/people` remain behind the established fail-closed `AccessRoute` admin guard.
- RED/GREEN: `test/admin-people.test.jsx` first failed because the two administrator page modules did not exist. It passed 8/8 after the minimal pages/components were added. A full-suite regression caused by the existing broad text assertion for the new navigation/page title was resolved by using the concise navigation label “People”, leaving “People and access” as the page heading.
- Verification: focused admin Vitest 8/8; full `pnpm test` 28 Node + 92 Vitest; ESLint exit 0; Vite build exit 0 with the existing chunk-size warning; `pnpm audit --audit-level=high` reported no known vulnerabilities; `git diff --check` exit 0.
- Remaining gate: the Task 1 disposable-database authorization verification remains mandatory before deployment; no deployment or push was performed.

### Security-review follow-up

- Three validated medium-severity findings were reproduced: the original `review_lecturer` function allowed replay/conflicting status overwrites and duplicate audit events, relied on browser-only note bounds, and the modal did not contain keyboard focus or handle Escape.
- RED: the migration contract passed 5/6 and failed because no later hardening migration existed. The focused administrator suite passed 8/10 and failed both focus-loop and idle-Escape cases.
- Added the later `20260828075322_harden_lecturer_review.sql` migration without editing the applied identity migration. It preserves the same signature, active-admin body authorization, `SECURITY DEFINER`, empty search path, explicit revoke/grant boundary, normalizes the note, rejects normalized notes over 500 characters with SQLSTATE `22023`, and uses one pending-only conditional update. A missing, non-lecturer, concurrently changed, replayed, or conflicting review returns the same generic `22023` state conflict; only a successful update can append an audit event.
- Supabase CLI fallback: two bounded bundled-Node attempts were made. `pnpm dlx supabase@latest migration --help` and `pnpm dlx supabase@latest migration new harden_lecturer_review` both stopped after package resolution without launching the CLI or creating a file. The migration therefore uses the safely captured UTC CLI-compatible timestamp `20260828075322`; the prior migration remains unchanged.
- Expanded the transactional SQL gate for normalized audit note storage, first approval success, opposite decision denial, replay denial, oversized direct-note denial, and unchanged audit count after all failed calls. The infrastructure-free migration contract inspects the new migration independently.
- `DecisionDialog` now starts on confirmation, loops Tab/Shift+Tab through enabled controls, disables note editing with the competing actions while submitting, closes on Escape only while idle, and retains the existing parent-controlled focus restoration.
- Focused GREEN: migration contract 6/6 and administrator Vitest 10/10. Live SQL execution remains blocked because this environment still has no `psql`, Docker, Podman, disposable Supabase runtime, or database credentials.
- Final local verification: full `pnpm test` passed 29 Node and 94 Vitest tests; ESLint exited 0; Vite production build exited 0 with the existing chunk-size warning/output behavior; `git diff --check` exited 0.

## Task 7 — roster-backed student activation foundation

- Status: implementation and offline verification in progress; live database execution remains a mandatory pre-deploy gate.
- Added a new immutable `20260828081147_student_account_activation.sql` migration. It normalizes existing roster contacts, replaces roster insertion with canonical contact handling, and adds authenticated-only `activate_student_account(text)`. The definer sets an empty search path, derives `auth.uid()` and confirmed Auth contacts itself, locks an unlinked pending roster record, then atomically activates the profile, assigns the protected student role, links the row, and audits only the roster ID. All unmatched/linked/replayed states return the same generic SQLSTATE `22023` error.
- Added administrator single-entry roster management, validation/normalization, generic failures, a repeat-submit lock, and Clear Academic student activation/home states. The browser supplies only a normalized student ID to the activation RPC; a fresh authoritative access refresh is required before navigation to `/student`.
- RED: the focused Vitest suite failed because roster form/activation modules and interactions were absent; the new migration contract failed because its migration file was absent. GREEN: focused roster/activation UI passed 9/9 and the migration contract passed 7/7. The expanded transactional SQL gate now validates verified contact match, unmatched denial, replay denial, role/status binding, audit privacy, and anonymous denial.
- The Supabase CLI package resolution completed without launching the migration command or creating a file, matching the prior environment limitation. The fallback uses the captured UTC CLI-compatible timestamp. No prior migration was changed.
- Final local verification: full `pnpm test` passed 31 Node and 103 Vitest tests; ESLint exited 0; Vite production build exited 0 with the existing chunk-size warning; `pnpm audit --audit-level=high` found no known vulnerabilities; and `git diff --check` exited 0. Live database verification remains blocked by unavailable Docker/`psql`/Supabase credentials.
- Security follow-up RED: four new migration-contract assertions failed because no later contact-uniqueness hardening existed. The immutable `20260828153338_harden_student_roster_contact_uniqueness.sql` migration now performs a mutation-free duplicate-group preflight, creates canonical partial unique indexes for eligible pending/unlinked email and phone routes, maps administrator insertion collisions to generic SQLSTATE `22023`, and requires activation to match through at least one uniquely identifying verified route. Ambiguous and unmatched activation remain indistinguishable and preserve profile, roster, and audit state.
- The transactional SQL gate now covers normalized-email and punctuated-phone insertion collisions, an adversarial legacy ambiguous state with no mutation, and a legitimate duplicate-email/unique-phone activation control. The SQL test drops the candidate indexes only inside its rollback-only transaction to exercise RPC defense in depth. Live database execution and preflight-count validation remain mandatory before deployment.
- Follow-up verification: the focused migration contract passed 12/12 and the focused activation/roster component suites passed 9/9. Full `pnpm test` passed 35 Node and 103 Vitest tests; ESLint exited 0; Vite production build exited 0 with the existing chunk-size warning; `pnpm audit --audit-level=high` found no known vulnerabilities; and `git diff --check` exited 0.
