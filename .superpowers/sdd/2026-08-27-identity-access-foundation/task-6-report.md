# Task 6 report — administrator dashboard and lecturer approval workflow

## Implementation

Added `/admin` and `/admin/people` views inside the established fail-closed admin route guard and Clear Academic `AppShell`. The dashboard calls only `get_admin_access_summary()` and validates a single non-negative aggregate response before rendering pending lecturers, active lecturers, active students, and suspended accounts. It never fetches or renders broad profile contact data.

The People view fetches only RLS-protected lecturer profile fields required to review access (`user_id`, `display_name`, `status`, and role). `PeopleTable` owns presentation and local filtering; it performs no network calls. `AdminPeople` is the sole owner of the decision RPC and calls `review_lecturer` with the Task 1 parameter names. It updates the row only after a successful authoritative RPC response.

`DecisionDialog` requires an explicit approval/rejection confirmation, allows an optional trimmed note capped at 500 characters, locks both actions during submission, and keeps server failure wording generic. Closing after cancellation returns focus to the initiating action. A successful decision removes that action with the pending state, so focus moves to the surviving lecturer-list heading instead of a disconnected control.

## TDD evidence

`test/admin-people.test.jsx` was authored before the production modules. Its initial focused Vitest invocation failed at import resolution because `AdminDashboard` and `AdminPeople` did not exist. After implementation, the same focused suite passed 8/8. It covers aggregate loading/error/zero states, aggregate-only rendering, pending lecturer actions without contact data, explicit approve/reject confirmation, a bounded note, submission locking, exact RPC arguments, success-only status update, safe RPC errors, empty guidance, and focus restoration.

## Verification

- `pnpm vitest run test/admin-people.test.jsx`: 8/8 passed.
- `pnpm test`: 28/28 Node tests and 92/92 Vitest tests passed.
- `pnpm lint`: exit 0.
- `pnpm build`: exit 0; the existing chunk-size warning remains.
- `pnpm audit --audit-level=high`: no known vulnerabilities.
- `git diff --check`: exit 0.

## Concerns

The browser work does not replace database authorization. A disposable Supabase/PostgreSQL execution of Task 1's migration and live RLS/RPC verification is still the mandatory pre-deploy gate. No deployment or push was performed.

## Security-review follow-up

The validated review findings were reproduced before implementation. The migration contract failed 1/6 because a later hardening migration did not exist. The focused administrator suite failed 2/10 because Tab escaped the intended focus order and Escape did not close an idle dialog.

Added `20260828075322_harden_lecturer_review.sql` as a new migration; the previously applied identity migration was not edited. The replacement function retains its exact signature, active-administrator body guard, `SECURITY DEFINER`, empty search path, and explicit authenticated-only execution grant. It trims the optional note, rejects a normalized note longer than 500 characters with SQLSTATE `22023` without truncation, and atomically updates only a lecturer whose current status is `pending`. PostgreSQL rechecks that predicate for a concurrent waiter after the row lock is released, so replayed, opposite, and racing decisions receive the same generic `22023` state conflict and cannot create another audit row. Audit insertion occurs only after the conditional update succeeds.

The executable SQL verification now proves first approval, normalized audit storage, opposite/replay/oversized-input failure, and unchanged review audit count. The infrastructure-free Node contract independently inspects the later migration's function, guard, note bound, conditional update, mutation ordering, and grants.

`DecisionDialog` now traps Tab and Shift+Tab among enabled controls, retains initial confirmation focus, disables note editing alongside action controls during submission, and permits Escape dismissal only while idle. Component coverage verifies focus cycling, Escape lockout during submission, and focus restoration after idle close.

Supabase CLI generation was attempted twice with the bundled Node runtime. Both `pnpm dlx supabase@latest migration --help` and `pnpm dlx supabase@latest migration new harden_lecturer_review` stopped after package resolution without launching the CLI; no file was generated. The fallback migration uses the captured UTC CLI-compatible timestamp `20260828075322`.

Live database verification remains blocked: `psql`, Docker, Podman, a disposable Supabase runtime, and database credentials are unavailable. The updated transactional SQL gate must pass before deployment. No deploy or push was performed.

Follow-up verification: migration contract 6/6, focused administrator Vitest 10/10, full Node 29/29, full Vitest 94/94, ESLint exit 0, Vite production build exit 0 with the existing chunk-size warning/output behavior, and `git diff --check` exit 0.
