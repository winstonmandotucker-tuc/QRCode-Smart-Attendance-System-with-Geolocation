# Task 7 report — roster-backed student activation foundation

## Implementation

Added the immutable `20260828081147_student_account_activation.sql` migration. Its `activate_student_account(text)` RPC is executable only by `authenticated`, runs as a `SECURITY DEFINER` with `search_path = ''`, and derives the authenticated caller from `auth.uid()`. It normalizes the supplied student ID; obtains verified email/phone state from `auth.users`; locks exactly one pending, unlinked roster record that matches an officially stored verified contact; and atomically activates the caller profile, changes the protected role to `student`, links the roster record, and appends an audit event with only a roster ID. Unmatched contacts, invalid IDs, conflicts, and replays return one generic error, so roster and account linkage are not disclosed.

The migration also canonicalizes stored roster contact data and replaces the administrator roster RPC to normalize phone/email values and require at least one contact. Existing applied migrations were not modified.

Added bound administrator roster inputs to **People and access** with normalized payloads, bounded validation, a single submission lock, generic error handling, and activation guidance. Added `/student/activate`, which sends only a normalized student ID and requires a new authoritative access refresh to confirm an active student before routing to `/student`. Added a Clear Academic `StudentHome` empty state in the standard `AppShell`.

## TDD evidence

`test/student-activation.test.jsx`, `test/admin-roster.test.jsx`, and the expanded migration contract were created before the new production modules/migration. The focused component run initially failed because the roster/activation UI was absent, and the Node migration contract failed because the student activation migration did not exist. After the minimal implementation, the focused component tests passed 9/9 and the migration contract passed 7/7.

The transactional SQL verifier now covers anonymous grant denial, unmatched contact denial, matched verified activation, normalized ID, one-user binding, student role/status activation, audit privacy, and replay denial. It remains unexecuted because this workspace has no Docker, `psql`, local Supabase runtime, or disposable project credentials.

## Verification and remaining gate

Offline verification: `pnpm test` passed 31 Node and 103 Vitest tests; `pnpm lint` exited 0; Vite production build exited 0 with the existing chunk-size warning; `pnpm audit --audit-level=high` found no known vulnerabilities; and `git diff --check` exited 0. Live authorization checks remain blocked by unavailable local/hosted database infrastructure.

The Supabase CLI package resolution was retried but did not run the command or produce a migration file; the fallback filename uses the captured UTC CLI-compatible timestamp. No deploy or push was performed. Before deployment, apply all migrations to a disposable database, execute `pnpm test:identity-db`, and manually verify anonymous and lecturer activation denial, administrator roster-add success, unmatched denial, matched activation, and second-attempt denial. Administrator MFA and device/credential-sharing limitations remain outside this task.

## Security follow-up — canonical contact ambiguity

A follow-up review found that a verified contact shared by multiple pending, unlinked roster rows could let a caller choose which student ID to claim. Four infrastructure-free contract tests were added first and failed until the later immutable `20260828153338_harden_student_roster_contact_uniqueness.sql` migration was introduced. No previously applied migration was edited.

The new migration first counts duplicate canonical email and normalized phone groups among eligible rows and aborts before any mutation with both operator-facing counts. Once clean, canonical partial unique indexes prevent new eligible duplicates while allowing active and historical rows to share contact data. The activation RPC uses confirmed Auth contact variables and requires at least one matching route to identify exactly one eligible row; ambiguity and no match return the same generic SQLSTATE `22023`. The administrator roster RPC converts index collisions to a generic validation error.

The expanded rollback-only SQL verifier checks normalized-email and punctuated-phone collisions, constructs legacy ambiguous rows after transactionally dropping the candidate indexes, proves ambiguity cannot mutate the profile, either roster row, or the audit log, and retains a successful duplicate-email/unique-phone control. Live execution is still required: apply all migrations to a disposable database, resolve any preflight-reported groups manually, run `pnpm test:identity-db`, and do not deploy until it passes.

Follow-up verification passed 12/12 focused migration contracts, 9/9 focused activation/roster component tests, 35/35 full Node tests, and 103/103 full Vitest tests. ESLint, the production build, dependency audit, and `git diff --check` also exited successfully; the build retained only its existing chunk-size warning.
