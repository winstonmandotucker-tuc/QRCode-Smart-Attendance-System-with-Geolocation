# EduTrack Identity and Access Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the production security foundation for one-school EduTrack Attendance: protected roles and account status, invite-only administrators, administrator-approved lecturers, roster-linked students, role-aware routing, and the Clear Academic authenticated shell.

**Architecture:** Supabase Auth owns credentials and sessions while PostgreSQL tables own authoritative role, approval, roster, and audit state. All browser reads and mutations pass through explicit RLS policies or narrowly scoped RPC functions; React route guards consume a single `get_my_access` contract for UX but never replace backend authorization. The existing Vite SPA remains deployable throughout the work.

**Tech Stack:** React 18.3.1, React Router 7.18.2, Vite 6.4.3, Supabase JS 2.112.4, PostgreSQL/RLS/RPC, Node test runner, Vitest 3.2.6, Testing Library 16.3.2, Tailwind CSS 3.4.19.

**Spec:** `docs/superpowers/specs/2026-08-27-edutrack-attendance-platform-design.md`

## Global Constraints

- This phase serves exactly one institution and uses timezone `Africa/Freetown`.
- Administrator registration is never public; the first administrator is bootstrapped through a controlled SQL function and subsequent administrators are invited by an administrator.
- Lecturer self-registration produces `pending` status and no protected lecturer access until administrator approval.
- Student activation must match an administrator-managed roster record; free-form student identity claims are not trusted.
- Authorization data is stored in protected tables and never derived from user-editable Auth metadata.
- RLS is enabled on every exposed table, and every `SECURITY DEFINER` function sets `search_path = ''`, checks the caller, and has explicit `REVOKE`/`GRANT` statements.
- Frontend code may use only the Supabase project URL and publishable key; no secret or service-role key is exposed through `VITE_*` variables.
- Precise student GPS behavior is unchanged in this phase; later QR/GPS work will consume the identity contracts defined here.
- Existing attendance functionality remains available until its authenticated replacement is verified.
- All user-facing pages include accessible loading, empty, error, denied, and session-expired states.

## File and interface map

- `supabase/migrations/<CLI timestamp>_identity_access_foundation.sql`: authoritative roles, profiles, account statuses, roster, audit events, RLS, and identity RPCs. Create it with `supabase migration new identity_access_foundation`; do not hand-invent the timestamp.
- `test/migration-identity-access.test.js`: source-level migration contract checks that run without external infrastructure.
- `src/auth/access.js`: pure role/status normalization and route-decision functions.
- `src/auth/AccessProvider.jsx`: one subscription-aware source of authenticated user/access state.
- `src/auth/useAccess.js`: context consumer with a stable public interface.
- `src/component/AccessRoute.jsx`: role/status-aware route guard.
- `src/component/AppShell.jsx`: Clear Academic authenticated navigation frame.
- `src/component/AccessState.jsx`: shared loading, pending, suspended, and denied presentations.
- `src/page/AdminDashboard.jsx`: institution access summary and pending lecturer queue.
- `src/page/AdminPeople.jsx`: lecturer decisions and roster listing/addition.
- `src/page/LecturerDashboard.jsx`: replacement for `ClassDetails.jsx` using authoritative access data.
- `src/page/PendingApproval.jsx`: explicit lecturer review state.
- `src/page/StudentActivate.jsx`: roster-backed activation request UI.
- `src/utils/validation.js`: bounded staff/student identifier and roster-entry validation.
- `src/App.jsx`: role routes and provider composition.
- `src/page/RegisterLecturer.jsx`: pending-registration copy and safe post-registration state.
- `src/page/LoginLecturer.jsx`: role-aware post-login destination.
- `src/index.css`: Clear Academic tokens, shell, cards, tables, status states, and responsive/accessibility rules.
- `test/access.test.js`: pure access-decision tests.
- `test/access-components.test.jsx`: provider, guards, shell, and state tests.
- `test/admin-people.test.jsx`: approval and roster workflows.
- `test/auth-pages.test.jsx`: lecturer registration/login/pending behavior.

---

### Task 1: Create the authoritative identity, role, status, roster, and audit schema

**Files:**
- Create via Supabase CLI: `supabase/migrations/<CLI timestamp>_identity_access_foundation.sql`
- Create: `test/migration-identity-access.test.js`

**Interfaces:**
- Consumes: existing `auth.users`, `public.lecturers`, `public.classes`, and `public.attendance` tables.
- Produces: enums `app_role` and `account_status`; tables `profiles`, `user_roles`, `student_roster`, `audit_events`; RPCs `get_my_access()`, `get_admin_access_summary()`, `review_lecturer(uuid,boolean,text)`, `add_student_roster_entry(text,text,text,text)`, and `bootstrap_first_admin(uuid,text)`.

- [ ] **Step 1: Discover and create the migration with the CLI**

Run:

```bash
pnpm dlx supabase@latest --help
pnpm dlx supabase@latest migration --help
pnpm dlx supabase@latest migration new identity_access_foundation
find supabase/migrations -maxdepth 1 -name '*_identity_access_foundation.sql' -print
```

Expected: exactly one CLI-generated migration path. Store that exact path in `MIGRATION_FILE` for the remaining commands in this task.

- [ ] **Step 2: Write the failing migration contract test**

Create `test/migration-identity-access.test.js`:

```js
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const migrationName = readdirSync("supabase/migrations")
  .find((name) => name.endsWith("_identity_access_foundation.sql"));
assert.ok(migrationName, "identity access migration is missing");
const sql = readFileSync(`supabase/migrations/${migrationName}`, "utf8");

test("identity migration enables RLS and protects authorization tables", () => {
  for (const table of ["profiles", "user_roles", "student_roster", "audit_events"]) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, "i"));
    assert.match(sql, new RegExp(`revoke all on public\\.${table} from anon, authenticated`, "i"));
  }
});

test("identity migration exposes only explicit access RPCs", () => {
  assert.match(sql, /revoke all on function public\.bootstrap_first_admin\(uuid,text\) from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.get_my_access\(\) to authenticated/i);
  assert.match(sql, /grant execute on function public\.get_admin_access_summary\(\) to authenticated/i);
  assert.match(sql, /grant execute on function public\.review_lecturer\(uuid,boolean,text\) to authenticated/i);
  assert.doesNotMatch(sql, /raw_user_meta_data[^;]+(?:role|admin)/i);
});
```

- [ ] **Step 3: Run the contract test to verify it fails**

Run: `node --test test/migration-identity-access.test.js`

Expected: FAIL because the generated migration is empty and lacks RLS/grants.

- [ ] **Step 4: Implement the migration**

Write the CLI-generated migration with these exact contracts:

```sql
create type public.app_role as enum ('admin', 'lecturer', 'student');
create type public.account_status as enum ('pending', 'active', 'suspended', 'rejected');

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 120),
  phone_number text check (phone_number is null or char_length(phone_number) between 7 and 24),
  status public.account_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid primary key references public.profiles(user_id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now()
);

create table public.student_roster (
  roster_id bigint generated always as identity primary key,
  student_id text not null unique check (student_id ~ '^[A-Z0-9][A-Z0-9/_-]{2,31}$'),
  full_name text not null check (char_length(full_name) between 2 and 120),
  email text,
  phone_number text,
  user_id uuid unique references auth.users(id) on delete set null,
  status public.account_status not null default 'pending',
  created_at timestamptz not null default now(),
  check (email is not null or phone_number is not null)
);

create table public.audit_events (
  event_id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(action) between 3 and 80),
  target_type text not null check (char_length(target_type) between 2 and 40),
  target_id text,
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
```

Add a private authorization helper that reads `user_roles`/`profiles`, not Auth user metadata. Replace the existing `handle_new_lecturer` trigger so lecturer signup creates `profiles(status='pending')`, `user_roles(role='lecturer')`, and the legacy `lecturers` row in one transaction. Implement `get_my_access()` returning exactly:

```sql
table(user_id uuid, display_name text, role public.app_role, status public.account_status)
```

Implement `review_lecturer` so only an active admin can set a lecturer to `active` or `rejected`, then insert an `audit_events` record. Implement `add_student_roster_entry` so only an active admin can add a normalized student record. Implement `bootstrap_first_admin` so it succeeds only when no admin row exists, requires the supplied Auth user to exist, creates/updates profile and role atomically, records an audit event, and grants execution to `postgres` only.

Implement `get_admin_access_summary()` as an active-admin-only RPC returning one row with `pending_lecturers bigint`, `active_lecturers bigint`, `active_students bigint`, and `suspended_accounts bigint`. Aggregate in SQL and return counts only; do not return identity rows.

Enable RLS on all four new tables. Revoke all table privileges from `anon` and `authenticated`, then grant only the columns/actions required by policies. Active admins may read all profiles/roles/roster/audit events; users may read their own profile/role; lecturers may not read other lecturer profiles; students may read only their linked roster row. Revoke function execution from `PUBLIC` before granting the minimum roles.

- [ ] **Step 5: Run the migration contract and existing tests**

Run:

```bash
node --test test/migration-identity-access.test.js
pnpm test
```

Expected: migration contract PASS; existing 17 tests PASS.

- [ ] **Step 6: Apply to a disposable/local database and verify behavior**

Run the available path in order of preference:

```bash
pnpm dlx supabase@latest db reset
pnpm dlx supabase@latest test db
```

If Docker is unavailable, apply the migration to the dedicated TrackAS Supabase project through the authenticated Supabase connection, then verify `get_my_access()` denies anonymous callers and returns no cross-user data. Record the exact environment limitation and executed verification in `SECURITY_AUDIT.md`.

- [ ] **Step 7: Commit**

```bash
git add -- "$MIGRATION_FILE" test/migration-identity-access.test.js SECURITY_AUDIT.md
git commit -m "feat: add role and account security foundation"
```

---

### Task 2: Implement pure access decisions and a single session/access provider

**Files:**
- Create: `src/auth/access.js`
- Create: `src/auth/AccessProvider.jsx`
- Create: `src/auth/useAccess.js`
- Create: `test/access.test.js`
- Create: `test/access-provider.test.jsx`

**Interfaces:**
- Consumes: Supabase `auth.getUser()`, `auth.onAuthStateChange()`, and `rpc('get_my_access')`.
- Produces: `resolveAccessDestination(access)`, `canAccess({access, roles})`, and `useAccess()` returning `{ user, access, state, error, refresh, signOut }` where `state` is `loading | anonymous | ready | denied | error`.

- [ ] **Step 1: Write failing pure decision tests**

Create `test/access.test.js` with cases asserting:

```js
import assert from "node:assert/strict";
import test from "node:test";
import { canAccess, resolveAccessDestination } from "../src/auth/access.js";

test("routes active roles to their home", () => {
  assert.equal(resolveAccessDestination({ role: "admin", status: "active" }), "/admin");
  assert.equal(resolveAccessDestination({ role: "lecturer", status: "active" }), "/lecturer");
  assert.equal(resolveAccessDestination({ role: "student", status: "active" }), "/student");
});

test("pending and suspended users never enter protected workspaces", () => {
  assert.equal(resolveAccessDestination({ role: "lecturer", status: "pending" }), "/account/pending");
  assert.equal(resolveAccessDestination({ role: "lecturer", status: "suspended" }), "/account/denied");
  assert.equal(canAccess({ access: { role: "admin", status: "suspended" }, roles: ["admin"] }), false);
});
```

- [ ] **Step 2: Run tests to verify missing-module failure**

Run: `node --test test/access.test.js`

Expected: FAIL with module-not-found for `src/auth/access.js`.

- [ ] **Step 3: Implement pure access functions**

`resolveAccessDestination(null)` returns `/loginLecturer`; unknown/malformed roles return `/account/denied`. `canAccess` returns true only for `status === 'active'` and a listed role. Export immutable arrays/constants for known roles/statuses so UI code does not duplicate string rules.

- [ ] **Step 4: Write failing provider tests**

Use an injectable `client` prop in `AccessProvider` tests. Cover authenticated/active, anonymous, missing access row, RPC failure, auth change refresh, and unsubscribe cleanup. Assert the provider calls `auth.getUser()` rather than trusting `getSession()` alone for authorization state.

- [ ] **Step 5: Implement provider and hook**

`AccessProvider` calls `auth.getUser()`, then `rpc('get_my_access')`. It stores no token or access payload in local storage. Auth events clear stale access immediately before reloading. `signOut` clears state even if the network sign-out call fails. `useAccess` throws a clear developer error outside the provider.

- [ ] **Step 6: Run focused and full tests**

Run:

```bash
node --test test/access.test.js
pnpm vitest run test/access-provider.test.jsx
pnpm test
```

Expected: all tests PASS.

- [ ] **Step 7: Commit**

```bash
git add -- src/auth/access.js src/auth/AccessProvider.jsx src/auth/useAccess.js test/access.test.js test/access-provider.test.jsx
git commit -m "feat: centralize authenticated access state"
```

---

### Task 3: Replace session-only guards with role- and status-aware routing

**Files:**
- Create: `src/component/AccessRoute.jsx`
- Create: `src/component/AccessState.jsx`
- Create: `src/page/PendingApproval.jsx`
- Modify: `src/App.jsx`
- Delete after callers migrate: `src/component/ProtectedRoute.jsx`
- Test: `test/access-components.test.jsx`

**Interfaces:**
- Consumes: `useAccess()` and `resolveAccessDestination()` from Task 2.
- Produces: `<AccessRoute roles={['admin']}>`, `<AccessRoute roles={['lecturer']}>`, and public account-state pages.

- [ ] **Step 1: Write failing route tests**

Test loading output with `aria-busy`, anonymous redirect preserving `location.pathname`, active-role success, wrong-role redirect, pending lecturer redirect, suspended denial, and RPC error retry. Use `MemoryRouter` and a mocked `useAccess` module.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm vitest run test/access-components.test.jsx`

Expected: FAIL because `AccessRoute` and account-state components do not exist.

- [ ] **Step 3: Implement shared access states and guard**

`AccessRoute` must never render children while state is unresolved. Anonymous users go to `/loginLecturer` with `{ from }`; pending users go to `/account/pending`; suspended/rejected/unknown users go to `/account/denied`; an active wrong-role user goes to their own role home.

- [ ] **Step 4: Update the router**

Wrap `RouterProvider` in `AccessProvider`. Add exact route groups:

```txt
/admin                 admin
/admin/people          admin
/lecturer              lecturer
/classSchedule         lecturer (legacy-compatible)
/previousClass         lecturer (legacy-compatible)
/student               student
/account/pending       authenticated pending lecturer
/account/denied        authenticated denied status
/attendance            public during transition
```

Remove `ProtectedRoute` only after no imports remain.

- [ ] **Step 5: Run focused and full tests**

Run:

```bash
pnpm vitest run test/access-components.test.jsx
pnpm test
pnpm lint
```

Expected: tests and lint PASS.

- [ ] **Step 6: Commit**

```bash
git add -- src/App.jsx src/component/AccessRoute.jsx src/component/AccessState.jsx src/page/PendingApproval.jsx test/access-components.test.jsx
git rm -- src/component/ProtectedRoute.jsx
git commit -m "feat: enforce role and account status routes"
```

---

### Task 4: Build the Clear Academic authenticated shell and lecturer home

**Files:**
- Create: `src/component/AppShell.jsx`
- Create: `src/component/StatCard.jsx`
- Create: `src/page/LecturerDashboard.jsx`
- Modify: `src/index.css`
- Modify: `src/App.jsx`
- Modify: `src/hooks/useLogout.jsx`
- Test: `test/app-shell.test.jsx`

**Interfaces:**
- Consumes: active access data from `useAccess()` and role-specific navigation descriptors.
- Produces: `<AppShell role="admin|lecturer|student" navigation={[...]}>` and a responsive lecturer home at `/lecturer`.

- [ ] **Step 1: Write failing shell tests**

Assert a skip link, one `main` landmark, visible role label, current-page navigation via `aria-current="page"`, keyboard-reachable mobile navigation, user menu, and sign-out. Assert the lecturer dashboard has loading, empty, error, and populated states.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm vitest run test/app-shell.test.jsx`

Expected: FAIL because shell components are absent.

- [ ] **Step 3: Implement Clear Academic tokens and shell**

Add CSS custom properties for `--edu-navy: #172341`, `--edu-blue: #2856d6`, `--edu-green: #19845e`, accessible amber/red states, neutral surfaces, focus rings, 44 px targets, reduced motion, and responsive sidebar/drawer behavior. Use `/trackAS.png` rather than importing assets from `public/`.

- [ ] **Step 4: Implement lecturer dashboard**

Load owned classes only through existing RLS. Show today's/upcoming classes, active status, attendance count when available, a schedule-class action, and clear empty/error/retry states. Replace `/classDetails` navigation with `/lecturer` while retaining a redirect from the legacy URL.

- [ ] **Step 5: Run tests, lint, and build**

Run:

```bash
pnpm vitest run test/app-shell.test.jsx
pnpm test
pnpm lint
pnpm build
```

Expected: all commands PASS without public-directory import warnings.

- [ ] **Step 6: Commit**

```bash
git add -- src/component/AppShell.jsx src/component/StatCard.jsx src/page/LecturerDashboard.jsx src/index.css src/App.jsx src/hooks/useLogout.jsx test/app-shell.test.jsx
git commit -m "feat: add Clear Academic role workspace shell"
```

---

### Task 5: Make lecturer registration and login approval-aware

**Files:**
- Modify: `src/page/RegisterLecturer.jsx`
- Modify: `src/page/LoginLecturer.jsx`
- Modify: `src/utils/validation.js`
- Modify: `src/index.css`
- Test: `test/auth-pages.test.jsx`
- Test: `test/validation.test.js`

**Interfaces:**
- Consumes: `resolveAccessDestination(access)` and Supabase signup/login APIs.
- Produces: pending lecturer registration confirmation and role-aware post-login routing.

- [ ] **Step 1: Write failing tests**

Cover normalized full name/email/phone, 12-character password rule, mismatch, duplicate submit lock, safe backend errors, successful signup to `/account/pending`, active admin login to `/admin`, active lecturer login to `/lecturer`, pending lecturer login to `/account/pending`, and suspended login to `/account/denied`.

- [ ] **Step 2: Run tests to verify current behavior fails**

Run: `pnpm vitest run test/auth-pages.test.jsx test/validation.test.js`

Expected: FAIL because login always navigates to `/classDetails` and registration copy does not reflect approval.

- [ ] **Step 3: Implement validation and state-safe forms**

Use one accessible error summary and field-linked errors. Do not disclose whether a specific account exists during login/recovery. After successful login, refresh access and route with `resolveAccessDestination`. After signup, show the email-confirmation requirement and administrator-approval requirement separately.

- [ ] **Step 4: Apply the Clear Academic public/auth layout**

Create a reusable split layout within the same files or extract `src/component/AuthLayout.jsx` if both pages exceed 180 lines. Use administrator-managed artwork only in the later branding plan; this phase uses current local assets with correct root URLs and meaningful/empty alt text based on whether the image is informative or decorative.

- [ ] **Step 5: Run focused and full verification**

Run:

```bash
pnpm vitest run test/auth-pages.test.jsx
pnpm test
pnpm lint
pnpm build
```

Expected: all commands PASS.

- [ ] **Step 6: Commit**

```bash
git add -- src/page/RegisterLecturer.jsx src/page/LoginLecturer.jsx src/utils/validation.js src/index.css test/auth-pages.test.jsx test/validation.test.js
git add -- src/component/AuthLayout.jsx 2>/dev/null || true
git commit -m "feat: add approval-aware staff authentication"
```

---

### Task 6: Deliver the administrator dashboard and lecturer approval workflow

**Files:**
- Create: `src/page/AdminDashboard.jsx`
- Create: `src/page/AdminPeople.jsx`
- Create: `src/component/PeopleTable.jsx`
- Create: `src/component/DecisionDialog.jsx`
- Modify: `src/App.jsx`
- Modify: `src/index.css`
- Test: `test/admin-people.test.jsx`

**Interfaces:**
- Consumes: active admin route, RLS-protected profile reads, and `review_lecturer(p_lecturer_id,p_approved,p_note)`.
- Produces: pending/active/suspended lecturer summaries and audited approval/rejection UI.

- [ ] **Step 1: Write failing admin workflow tests**

Test dashboard metric loading/error/empty states; pending lecturer table; approve and reject confirmation; optional bounded decision note; disabled repeated submit; successful row/status update; safe RPC error; keyboard/focus return after dialog close; and no rendering of phone/email in broad dashboard metrics.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm vitest run test/admin-people.test.jsx`

Expected: FAIL because administrator pages do not exist.

- [ ] **Step 3: Implement focused components**

`PeopleTable` owns rendering/filter controls but no network calls. `DecisionDialog` requires explicit confirmation, caps the note at 500 characters, and returns `{ approved, note }`. `AdminPeople` owns the RPC call and refresh. `AdminDashboard` loads `get_admin_access_summary()` from Task 1 rather than downloading complete identity rows to count in the browser.

- [ ] **Step 4: Add navigation and responsive states**

Add `/admin` and `/admin/people` to `AppShell` navigation. Include pending badges, skeletons, empty guidance, retry controls, and narrow-screen card rows without horizontal overflow.

- [ ] **Step 5: Run all verification**

Run:

```bash
pnpm vitest run test/admin-people.test.jsx
pnpm test
pnpm lint
pnpm build
pnpm audit --audit-level=high
git diff --check
```

Expected: tests/build/lint PASS, no high-severity dependency findings, and no whitespace errors.

- [ ] **Step 6: Commit**

```bash
git add -- src/page/AdminDashboard.jsx src/page/AdminPeople.jsx src/component/PeopleTable.jsx src/component/DecisionDialog.jsx src/App.jsx src/index.css test/admin-people.test.jsx
git commit -m "feat: add audited lecturer approval console"
```

---

### Task 7: Add roster-backed student activation foundation

**Files:**
- Create: `src/page/StudentActivate.jsx`
- Create: `src/page/StudentHome.jsx`
- Create: `src/component/RosterEntryForm.jsx`
- Modify: `src/page/AdminPeople.jsx`
- Modify: `src/App.jsx`
- Modify: `src/utils/validation.js`
- Test: `test/student-activation.test.jsx`
- Test: `test/admin-roster.test.jsx`

**Interfaces:**
- Consumes: `add_student_roster_entry`, protected roster reads, and a new `activate_student_account(p_student_id text)` RPC that matches the authenticated user's verified email/phone to one unlinked roster row.
- Produces: `/student/activate`, `/student`, and administrator single-entry roster management. CSV bulk import is intentionally deferred to its own plan.

- [ ] **Step 1: Extend the migration test and migration contract**

Add assertions that `activate_student_account(text)` is executable only by `authenticated`, normalizes the student ID, requires verified Auth contact matching, rejects already-linked rows, assigns `student` role/active status atomically, and creates an audit event without recording raw verification tokens.

- [ ] **Step 2: Write failing component tests**

Cover administrator roster addition with duplicate/invalid/server-error states; student activation with unmatched contact, already linked, success, repeated submit lock, and role refresh to `/student`; and student-home empty state.

- [ ] **Step 3: Run tests to verify failure**

Run: `pnpm vitest run test/student-activation.test.jsx test/admin-roster.test.jsx`

Expected: FAIL because pages/RPC integration do not exist.

- [ ] **Step 4: Implement activation and roster UI**

The browser sends only normalized student ID to `activate_student_account`; the database derives the caller from `auth.uid()` and compares verified Auth contact values. Do not accept a user-supplied email/phone as proof. Administrator roster forms bound each field and clearly state that activation requires a matching verified contact.

- [ ] **Step 5: Run full verification and live authorization checks**

Run:

```bash
pnpm test
pnpm lint
pnpm build
pnpm audit --audit-level=high
git diff --check
```

Against the TrackAS Supabase project, verify anonymous denial, lecturer denial, admin roster add success, unmatched student activation denial, matched activation success, and second activation denial. Remove any test Auth users/roster rows created solely for verification through a documented, explicitly targeted cleanup.

- [ ] **Step 6: Update operational documentation**

Update `README.md` and `SECURITY_AUDIT.md` with administrator bootstrap, lecturer approval, student activation, exact migration command, live verification results, MFA next step, and remaining identity/device limitations.

- [ ] **Step 7: Commit**

```bash
git add -- src/page/StudentActivate.jsx src/page/StudentHome.jsx src/component/RosterEntryForm.jsx src/page/AdminPeople.jsx src/App.jsx src/utils/validation.js test/student-activation.test.jsx test/admin-roster.test.jsx README.md SECURITY_AUDIT.md
git commit -m "feat: add roster-backed student activation"
```

---

### Task 8: Final security, accessibility, and compatibility verification

**Files:**
- Modify: `README.md`
- Modify: `SECURITY_AUDIT.md`

**Interfaces:**
- Consumes: the complete identity/access foundation.
- Produces: a verified checkpoint ready for the QR lifecycle and branding implementation plans.

- [ ] **Step 1: Run the complete local quality gate**

```bash
pnpm test
pnpm lint
pnpm build
pnpm audit --audit-level=high
git diff --check
```

Expected: all tests/lint/build PASS; no high-severity dependency findings; no whitespace errors.

- [ ] **Step 2: Run database security checks**

Run Supabase security and performance advisors. Resolve errors. Document warnings that remain intentional, including only those `SECURITY DEFINER` RPCs whose public/authenticated execution is required and whose bodies enforce their own caller/token authorization.

- [ ] **Step 3: Manually verify role boundaries**

Verify these exact cases in a clean browser session:

```txt
anonymous -> protected admin/lecturer/student routes denied
pending lecturer -> pending page only
active lecturer -> lecturer routes only
suspended lecturer -> denied immediately after refresh/session update
active student -> student routes only
active admin -> admin routes and approval/roster actions
wrong-role direct URL -> redirected without protected page flash
```

- [ ] **Step 4: Verify accessibility and responsive states**

Check keyboard-only navigation, focus order/restoration, visible focus, semantic headings/landmarks, error/status announcements, reduced motion, and widths 320 px, 375 px, 768 px, and desktop.

- [ ] **Step 5: Record exact outcomes**

Add commands, counts, Supabase advisor results, environment limitations, and remaining risks to `SECURITY_AUDIT.md`. Keep test credentials out of committed files.

- [ ] **Step 6: Commit verification documentation**

```bash
git add -- README.md SECURITY_AUDIT.md
git commit -m "docs: verify identity and access foundation"
```

## Follow-on implementation plans

After this plan is green, create and execute these separate plans in order:

1. `qr-session-lifecycle-and-distribution`: authenticated student attendance, rotating QR, fullscreen, print, PDF, share/copy, closure, rate limits, anomaly evidence.
2. `institution-branding-and-content`: secure Storage bucket, upload validation, Clear Academic landing/auth pages, preview/publish/versioning, privacy/restriction content.
3. `admin-analytics-audit-and-retention`: aggregate metrics, live monitoring, anomaly review, immutable correction flows, retention jobs, privacy-safe exports.
4. `vercel-production-deployment`: SPA rewrites, headers/CSP, environment configuration, Supabase production URLs, CI, real-device Safari/Chrome verification.
