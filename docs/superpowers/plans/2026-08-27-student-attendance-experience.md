# TrackAS Student Attendance Experience Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the approved mobile-first QR attendance journey with accessible form validation, explicit location verification, and a server-backed success receipt.

**Architecture:** Keep `Attendance.jsx` as the orchestration boundary and move presentation into focused components. Put deterministic validation, error mapping, and injectable geolocation logic in `src/utils/attendance.js`; continue using Supabase RPCs as the security boundary and expand `mark_attendance` to return receipt fields.

**Tech Stack:** React 18.3.1, React Router 7.18.2, Vite 6.4.3, Tailwind CSS 3.4.19, Supabase JS 2.112.4, Postgres/RLS/RPC, Node test runner, Vitest 3.2.6, React Testing Library.

**Spec:** `docs/superpowers/specs/2026-08-27-student-attendance-experience-design.md`

## Global Constraints

- Preserve Vercel frontend plus Supabase backend architecture.
- Do not add student accounts, native apps, biometrics, device attestation, dynamic QR rotation, or offline submission.
- Do not trust URL-provided course metadata, coordinates, client time, distance, or success state.
- Never log QR bearer tokens, student coordinates, matriculation numbers, or raw Supabase errors.
- Request fresh high-accuracy geolocation only after the student submits.
- Support 320 px and wider without horizontal scrolling and respect reduced motion.
- Do not commit, push, deploy, or modify unrelated repositories.

---

### Task 1: Attendance utility contract

**Files:**
- Create: `src/utils/attendance.js`
- Create: `test/attendance.test.js`
- Modify: `src/utils/validation.js`
- Modify: `test/validation.test.js`

**Interfaces:**
- Produces: `validateAttendanceIdentity({ name, matricNumber }) -> { values, errors, isValid }`.
- Produces: `getFreshPosition(geolocation, secureContext, hostname) -> Promise<{ latitude, longitude, accuracy }>`.
- Produces: `mapAttendanceError(error) -> { kind, message }`.
- Consumes: existing `normalizeText`, `validateMatricNumber`, `validateStudentName`, and `friendlyError` functions.

- [ ] **Step 1: Write failing identity validation tests**

Add Node tests proving valid input is normalized, both empty fields return field-specific messages, invalid matriculation syntax is rejected, and unexpected properties are not returned.

- [ ] **Step 2: Run the identity tests and verify RED**

Run: `node --test test/attendance.test.js`

Expected: FAIL because `src/utils/attendance.js` does not exist.

- [ ] **Step 3: Implement minimal identity validation**

Implement a pure function that returns only normalized `name` and uppercase `matricNumber`, plus `errors.name`, `errors.matricNumber`, and `isValid`.

- [ ] **Step 4: Run identity tests and verify GREEN**

Run: `node --test test/attendance.test.js`

Expected: all identity tests pass.

- [ ] **Step 5: Write failing geolocation and error-mapping tests**

Cover insecure non-localhost rejection, missing API rejection, successful coordinate reduction, permission denied, timeout/unavailable, duplicate attendance, closed session, insufficient accuracy, out-of-range, and unknown backend errors.

- [ ] **Step 6: Run the new tests and verify RED**

Run: `node --test test/attendance.test.js`

Expected: FAIL because `getFreshPosition` and `mapAttendanceError` are missing.

- [ ] **Step 7: Implement minimal geolocation and safe error mapping**

Wrap `getCurrentPosition` with `{ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }`, reduce the result to three numeric properties, and return allow-listed UI messages without preserving raw backend details.

- [ ] **Step 8: Run utility tests and verify GREEN**

Run: `node --test test/attendance.test.js test/validation.test.js`

Expected: all tests pass.

### Task 2: Presentational attendance components

**Files:**
- Create: `src/component/AttendanceSessionCard.jsx`
- Create: `src/component/AttendanceForm.jsx`
- Create: `src/component/LocationVerification.jsx`
- Create: `src/component/AttendanceReceipt.jsx`
- Create: `test/attendance-components.test.jsx`
- Modify: `package.json`
- Modify: `pnpm-lock.yaml`

**Interfaces:**
- `AttendanceSessionCard({ session })` consumes public session fields only.
- `AttendanceForm({ values, errors, isSubmitting, onChange, onSubmit, errorMessage })` emits field changes and submit.
- `LocationVerification()` renders a live verification status.
- `AttendanceReceipt({ receipt, student })` renders server time/course and submitted identity.

- [ ] **Step 1: Add pinned component-test dependencies**

Add exact dev versions of `@testing-library/react`, `@testing-library/dom`, and `jsdom`; update the frozen pnpm lockfile.

- [ ] **Step 2: Write failing component tests**

Test semantic course metadata, associated labels/errors, disabled submit state, live verification status, and receipt content sourced from provided receipt values.

- [ ] **Step 3: Run component tests and verify RED**

Run: `node --test test/attendance-components.test.jsx`

Expected: FAIL because the four component modules do not exist.

- [ ] **Step 4: Implement the four minimal components**

Use semantic HTML, native inputs/buttons, `aria-invalid`, `aria-describedby`, `role="alert"`, and `role="status"`. Do not import Supabase in any component.

- [ ] **Step 5: Run component tests and verify GREEN**

Run: `node --test test/attendance-components.test.jsx`

Expected: all component tests pass.

### Task 3: Server-backed attendance receipt

**Files:**
- Modify: `supabase/migrations/20260826000000_secure_attendance.sql`
- Create: `supabase/tests/attendance_security.sql`
- Modify: `SECURITY_AUDIT.md`

**Interfaces:**
- Expands `public.mark_attendance(...)` return table to `(recorded_at timestamptz, distance_m double precision, course_code text, course_title text)`.
- Preserves the existing parameter signature and grants for `anon` and `authenticated`.

- [ ] **Step 1: Write SQL integration assertions first**

Add pgTAP-compatible assertions documenting successful receipt values, invalid tokens, closed windows, inaccurate/out-of-range locations, uniqueness, and cross-lecturer RLS. Guard the test file with local-test setup comments and exact `supabase test db` command.

- [ ] **Step 2: Attempt the SQL test and record RED or the infrastructure blocker**

Run: `supabase test db`

Expected locally: FAIL because the function returns only two fields. If Supabase CLI/Docker is absent, record the exact command failure in `SECURITY_AUDIT.md` and continue with static SQL review.

- [ ] **Step 3: Expand the RPC return contract**

Capture the stored class code/title and return them with database `recorded_at` and calculated distance. Do not expose stored/reported coordinates or token material.

- [ ] **Step 4: Run SQL tests or static verification**

Run: `supabase test db` when infrastructure exists; otherwise run targeted `rg` checks for function signature, grants, RLS policies, and absence of coordinate fields in the return table.

### Task 4: Attendance page state machine

**Files:**
- Modify: `src/page/Attendance.jsx`
- Create: `test/attendance-page.test.jsx`
- Modify: `src/App.jsx`

**Interfaces:**
- Consumes Task 1 utility functions and Task 2 components.
- Consumes `get_attendance_session` and expanded `mark_attendance` RPC responses.
- Produces page states `loading`, `invalid`, `ready`, `verifying`, and `success`.

- [ ] **Step 1: Write failing page-state tests**

Cover missing QR parameters, invalid/expired sessions, ready session rendering, client validation preserving values, submit lock during geolocation, safe RPC failure with retry, and server-backed success receipt.

- [ ] **Step 2: Run page tests and verify RED**

Run: `node --test test/attendance-page.test.jsx`

Expected: FAIL because the current page redirects to `/success` and does not render the approved state model.

- [ ] **Step 3: Implement the minimal state coordinator**

Keep Supabase calls in the page, use an `isSubmitting` guard, request coordinates only after valid form submission, clear coordinate references after the RPC settles, preserve identity fields on recoverable errors, and render the receipt without redirecting.

- [ ] **Step 4: Implement focus management**

Focus the invalid/error summary after failure and the success heading after receipt transition without adding custom tab order.

- [ ] **Step 5: Run page and complete tests and verify GREEN**

Run: `node --test`

Expected: all tests pass.

### Task 5: Responsive visual implementation

**Files:**
- Modify: `src/index.css`
- Modify: `src/component/Input.jsx` only if shared form behavior remains necessary
- Modify: `README.md`

**Interfaces:**
- Produces TrackAS CSS classes used by the Task 2 components and Task 4 page.
- No data or security contract changes.

- [ ] **Step 1: Add structural assertions for accessibility hooks**

Extend component tests to assert the location status, error summary, success heading, and input description IDs required by the styles and focus behavior.

- [ ] **Step 2: Run tests and verify RED**

Run: `node --test test/attendance-components.test.jsx test/attendance-page.test.jsx`

Expected: FAIL on the missing structural hooks.

- [ ] **Step 3: Add the approved responsive styles**

Implement mobile-first application shell, brand header, session card, form, verification indicator, receipt, focus ring, 44 px controls, 320 px reflow, and reduced-motion override. Use CSS classes rather than inline style objects.

- [ ] **Step 4: Run tests and verify GREEN**

Run: `node --test`

Expected: all tests pass.

- [ ] **Step 5: Update local documentation**

Document the student flow, exact environment variables, local Supabase commands, Vercel deployment order, privacy limitation, and manual mobile verification checklist in `README.md` and `SECURITY_AUDIT.md`.

### Task 6: Final verification

**Files:**
- Review all modified files; no new production behavior.

**Interfaces:**
- Verifies every acceptance criterion in the design specification.

- [ ] **Step 1: Run the full automated suite**

Run: `node --test`

Expected: zero failed tests.

- [ ] **Step 2: Run static and production checks**

Run: `pnpm lint && pnpm build && pnpm audit --prod && git diff --check`

Expected: all commands exit zero; document any non-failing bundle warning.

- [ ] **Step 3: Verify environment-dependent checks**

Run when available: `supabase db reset && supabase test db`.

Expected: migration and SQL tests pass. If the CLI/Docker remains unavailable, preserve the exact blocker and the commands the environment owner must run.

- [ ] **Step 4: Review repository scope and local documentation**

Confirm `git status --short` contains only TrackAS changes, all specs/plans/reports are local, no credentials are present, and no commit or remote write occurred.
