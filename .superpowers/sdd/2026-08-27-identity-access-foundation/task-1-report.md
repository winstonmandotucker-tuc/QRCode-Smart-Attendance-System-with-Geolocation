# Task 1 report — authoritative identity/access schema

## Implementation

Added the authoritative `app_role` and `account_status` enums and the `profiles`, `user_roles`, `student_roster`, and `audit_events` tables with the exact required columns and constraints. Existing lecturer rows are backfilled as pending lecturers, and the Auth trigger now creates the authoritative pending profile, lecturer role, and legacy lecturer row atomically.

Authorization uses `private.has_active_role(app_role)`, a schema-qualified `SECURITY DEFINER` helper whose decision reads only `profiles` and `user_roles`. It never reads user-editable Auth metadata for authorization. All four tables have RLS enabled. `anon` has no table privileges; `authenticated` receives read-only table grants, with policies limiting ordinary users to their own profile/role, active students to their linked roster row, and active administrators to all protected rows.

Added the required RPCs:

- `get_my_access()` returns exactly `(user_id uuid, display_name text, role app_role, status account_status)` for the caller.
- `review_lecturer(p_lecturer_id,p_approved,p_note)` requires an active administrator, updates only lecturer accounts to active/rejected, and audits the decision.
- `add_student_roster_entry(...)` requires an active administrator, normalizes identifiers/contact data, inserts the roster row, and audits it.
- `bootstrap_first_admin(uuid,text)` locks the role table, rejects a second administrator, requires an Auth user, atomically upserts the active profile/admin role, audits the bootstrap, and is executable only by `postgres`.
- `get_admin_access_summary()` requires an active administrator and returns one aggregate-only count row.

All public functions have default `PUBLIC` execution revoked before minimum grants are applied. Security-definer functions pin an empty search path and schema-qualify database objects.

## Test results

- Bundled Node `--test test/*.test.js`: 10/10 passed.
- Vitest: 2 files, 7/7 tests passed.
- ESLint: exit 0.
- Vite 6.4.3 build: exit 0; only the existing bundle-size warning.
- `git diff --check`: exit 0.

## RED/GREEN evidence

`test/sql/identity_access_verification.sql` was created before the migration. It is a real transactional PostgreSQL verification, not a migration-source regex test. It checks catalogs and privileges, then creates isolated Auth users and exercises trigger/RPC/RLS behavior under `postgres`, `authenticated`, and `anon`, rolling back all fixtures.

A database RED and GREEN could not be observed. The environment has no `psql`, `postgres`, `pg_prove`, Docker, Podman, Colima, database listener, Supabase project configuration, database credentials, or Supabase MCP connection. `pnpm dlx supabase@latest --help` resolved Supabase CLI 2.115.0 but timed out downloading `@supabase/cli-darwin-x64`; the direct official 41.7 MiB GitHub binary download was also too slow and was terminated. Consequently the migration has a CLI-compatible timestamp name but was created using the controller-approved fallback.

Required deployment gate: apply both migrations to a disposable Supabase database, then run `psql -X -v ON_ERROR_STOP=1 -f test/sql/identity_access_verification.sql`. Do not deploy until it passes.

## Files changed

- `supabase/migrations/20260827133243_identity_access_foundation.sql`
- `test/sql/identity_access_verification.sql`
- `SECURITY_AUDIT.md`
- `.superpowers/sdd/2026-08-27-identity-access-foundation/progress.md`
- `.superpowers/sdd/2026-08-27-identity-access-foundation/task-1-report.md`

## Self-review

Checked each brief contract against the migration, including exact enum values and `get_my_access()` output types, role/status authority, active-admin checks, normalization, atomic audit side effects, bootstrap locking, RLS policy scope, table grants, RPC grants, and the absence of metadata-derived authorization. Reviewed the Task 6 consumer and aligned `review_lecturer` parameter names with `p_lecturer_id`, `p_approved`, and `p_note`. `git diff --check`, lint, build, and the existing test suite are clean.

## Concerns

The SQL migration and verification have not been parsed or executed by PostgreSQL, so database syntax, Supabase Auth schema compatibility, runtime RLS behavior, and Database Advisor findings remain unverified. The migration file was not produced by a successful CLI invocation because both supported CLI acquisition paths timed out. These are deployment blockers, not optional follow-up work.

## Spec-review follow-up

The security review found that the legacy `create_class_session()` definer trusted only `auth.uid()`. Because the revised signup trigger creates the legacy `lecturers` row while the authoritative profile is still pending, the legacy foreign key no longer represented approval. The same stale assumption existed in class read/update and attendance owner policies. The bootstrap RPC also relied only on its ACL, leaving no defense if a later grant widened execution.

Added the mandatory infrastructure-free `test/migration-identity-access.test.js`. Its initial focused run was a genuine RED: 5 tests ran, 2 passed and 3 failed for the missing class-function guard, missing policy replacements, and missing bootstrap caller check. After the fix, the same focused suite passed 5/5.

`create_class_session()` is now replaced by this migration and rejects callers unless `private.has_active_role('lecturer')` is true before its insert. The legacy class read/update and attendance owner-read policies are replaced and require the same active lecturer check in addition to ownership. `bootstrap_first_admin()` now requires `session_user = 'postgres'` inside its definer body before locking or mutating any role. Its existing postgres-only grant and single-admin lock remain in place.

The executable PostgreSQL verification was extended to assert that a pending lecturer is denied class creation and an administrator-approved lecturer succeeds. The remaining legacy definers were audited: `handle_new_lecturer()` is trigger-only; `get_attendance_session()` is an intentionally bearer-token-gated read; `mark_attendance()` is the intentionally public bearer-token/geolocation attendance mutation. The identity review, roster, and summary definers already require active administrator status.

Follow-up verification: Node tests 15/15 passed (including the 5 migration contract tests), Vitest tests 7/7 passed, ESLint exited 0, Vite build exited 0 with the pre-existing chunk-size warning, and `git diff --check` exited 0. Live execution of `test/sql/identity_access_verification.sql` remains blocked by the previously documented PostgreSQL/Supabase runtime limitation. The historical CLI-generation deviation remains documented; the already-committed migration was not renamed.

## Database-verification gate follow-up

Expanded `test/sql/identity_access_verification.sql` so `anon` is checked both through catalog privileges and actual denied calls for `get_my_access`, `get_admin_access_summary`, `review_lecturer`, `add_student_roster_entry`, `create_class_session`, and `bootstrap_first_admin`. The same transaction proves approved lecturer class creation, seeds an owned attendance row, suspends the lecturer, then verifies class creation, class visibility, attendance visibility, and class updates are denied.

Added the dependency-free `scripts/verify-identity-access-db.js` and package command `pnpm test:identity-db`. This command is deliberately excluded from the ordinary `pnpm test` suite. It requires:

```bash
IDENTITY_DB_VERIFY_CONFIRM=identity-access-test-database \
IDENTITY_TEST_DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:54322/postgres' \
pnpm test:identity-db
```

Remote disposable test databases additionally require `IDENTITY_DB_VERIFY_ALLOW_REMOTE_TEST=identity-access-remote-test-database`. The wrapper ignores generic `DATABASE_URL`, rejects production-looking targets, requires the extra remote confirmation, passes the connection URL through `PGDATABASE` rather than process arguments, and fails closed when `psql` is unavailable. `test/identity-db-verifier.test.js` recorded RED at 0/4 before the wiring existed and GREEN at 4/4 afterward.

This package command is a mandatory pre-deploy gate after migrations are applied to a disposable database. It has not executed locally: no `psql` client or disposable PostgreSQL/Supabase runtime is available. The live SQL result therefore remains the unresolved deployment gate.

Final offline verification passed 19/19 Node tests and 7/7 Vitest tests; ESLint, the Vite production build, and `git diff --check` exited 0. The focused verifier test recorded RED at 0/4 and GREEN at 4/4. A direct invocation of the wrapper without confirmation exited 1 with its safe refusal message; no database credentials were supplied or logged.
