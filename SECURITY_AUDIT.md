# TrackAS security and implementation report

## Scope and reviewed baseline

Reviewed upstream commit `c69ef0ece6eb5cb08cca41873586db9c5e3c6b41` from `paulthadev/QRCode-Smart-Attendance-System-with-Geolocation`. The original project was a React 18/Vite 5 single-page application using Tailwind/DaisyUI, React Router, Supabase Auth/PostgREST, Leaflet/OpenStreetMap, QR generation, and Vercel Analytics. It had no server code, database migration, tests, CI, or reproducible schema. The browser directly read and replaced a JSON `attendees` array on a class row.

## Threat model and original findings

| Severity | Finding and evidence | Resolution |
| --- | --- | --- |
| Critical | Attendance trusted `courseId`, venue coordinates, and range calculation from URL/client (`Attendance.jsx`). Anyone could change coordinates or call PostgREST directly. | QR now holds a 256-bit token; only its SHA-256 digest is stored. A database RPC validates token, server time, distance, GPS accuracy, and uniqueness atomically. |
| Critical | No schema or RLS policies were shipped, while the public client performed reads/inserts/updates. Security depended on unknown dashboard state. | Added a complete migration with RLS, ownership predicates, minimal grants, constraints, and locked-down functions. |
| High | Lecturer routes were navigable without an auth guard; ownership was filtered only in client queries. | Added session route guards and enforced ownership in RLS. UI guards are usability only; RLS is the security boundary. |
| High | Lecturer profile lookup/creation used email and did not bind rows to `auth.uid()`, permitting fragile identity mapping and possible IDOR under weak RLS. | Profile primary key now references `auth.users(id)` and is created by an auth trigger. Authorization never uses editable user metadata. |
| High | Read-modify-write of a JSON attendee array allowed lost updates/races, duplicates, mass assignment, and unbounded row growth. | Normalized `attendance` table, constraints, unique `(course_id, matric_no)`, and row lock/atomic insert. |
| High | QR codes were reusable indefinitely and exposed authoritative venue coordinates. | Session token, active flag, bounded start/end window, and no coordinates in the QR URL. Lecturer can close a session by setting `is_active=false`. |
| Medium | Browser geolocation had no accuracy requirement; a 20 m threshold is often smaller than reported GPS error. | Server requires acceptable `coords.accuracy` and uses conservative `distance + accuracy <= radius`. Default radius is 50 m and configurable within 20–500 m. |
| Medium | Reverse-geocoding text was interpolated into Leaflet popup HTML (DOM XSS risk). | Popup content is created with `textContent`; request uses native `fetch`. |
| Medium | CSV/Excel exports accepted student-controlled values, allowing spreadsheet formula injection; `xlsx` also increased supply-chain exposure. | CSV cells are quoted/escaped and formula-leading values are prefixed. XLSX export/dependency removed. |
| Medium | Raw backend errors were shown/logged, exposing implementation details. | Added allow-listed user-safe messages and generic fallbacks. |
| Medium | No CSP or browser security headers. | Added Vercel CSP, framing, MIME, referrer, and permissions headers. |
| Low | Registration allowed weak passwords and implied email verification was bypassed. | Client requires 12 characters; Supabase email confirmation must remain enabled. Server-side Auth password policy is still required. |

No real secrets were committed in the reviewed source. A Supabase publishable/legacy anon key is designed for browser exposure, but a secret/service-role key must never use a `VITE_` variable.

## Architecture after changes

The browser uses Supabase Auth for lecturers. RLS restricts lecturer/profile/class/attendance reads to `auth.uid()` ownership. Authenticated lecturers create a class through `create_class_session`; it returns a one-time random plaintext QR token and persists only its digest. Anonymous students can read limited session display data and submit via narrowly granted RPCs. `mark_attendance` serializes submissions for a class and performs all decisive checks in Postgres.

Tables: `lecturers` (auth-bound profile), `classes` (owner, session/window, venue, token digest), and `attendance` (normalized immutable records). No student coordinates are exposed to anonymous users.

## Prerequisites and exact setup

- Node.js 20 or 22 LTS and pnpm 11 (Node 24.19.0 and pnpm 11.19.0 were used for local checks in this workspace).
- Docker Desktop or a compatible Docker daemon for local Supabase.
- Supabase CLI 2.x, or a hosted Supabase project.

```bash
git clone https://github.com/paulthadev/QRCode-Smart-Attendance-System-with-Geolocation.git
cd QRCode-Smart-Attendance-System-with-Geolocation
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env.local
supabase start
supabase db reset
```

Copy the local API URL and publishable/anon key printed by `supabase status` into `.env.local`. For hosted infrastructure, run `supabase link --project-ref YOUR_REF`, then `supabase db push`, and use the hosted project URL/publishable key. In Supabase Auth settings, enable email confirmation, set the Site URL and exact redirect allow-list, require at least 12-character passwords, disable anonymous Auth users, keep JWT expiry short for the risk profile, and configure SMTP before production.

```bash
pnpm dev -- --host 127.0.0.1
pnpm test
pnpm lint
pnpm build
pnpm preview -- --host 127.0.0.1
```

There is no seed and no committed test account. Create a lecturer through the registration UI; confirmation mail behavior depends on local/hosted Auth configuration. Never commit generated credentials.

## Migration and deployment notes

The migration is `supabase/migrations/20260826000000_secure_attendance.sql`. It is a clean baseline and intentionally replaces assumptions about the undocumented original dashboard schema. Back up a populated deployment before applying it. Existing deployments should map legacy lecturer IDs and JSON attendees into the normalized tables in a reviewed, deployment-specific data migration; do not run a destructive reset against production.

Deploy only over HTTPS because browsers restrict precise geolocation to secure contexts. Vercel reads `vercel.json`; other hosts must reproduce those headers and SPA fallback. Restrict the Supabase Data API exposed schemas, keep RLS enabled, run Database Advisors, and never expose secret/service-role keys.

## Verification record

The upstream clone transport initially produced an invalid local HEAD, so the exact commit archive was used; the Git metadata subsequently resolved to `main` at the same commit. The bundled runtime provided Node 24.19.0 and pnpm 11.19.0 but no npm. Final verification on 2026-08-27: Node tests passed 10/10; Vitest component/page tests passed 7/7; ESLint exited 0; Vite 6.4.3 production build exited 0 with only a bundle-size warning; `git diff --check` exited 0; and the full `pnpm audit` reported zero vulnerabilities across 481 production, development, and optional dependencies. `supabase test db` could not run because the `supabase` executable is absent, and no Docker executable, project credentials, or live instance was available. Migration execution, Auth email, RLS integration, and real-device geolocation therefore remain environment-owner verification steps.

Task 1 identity/access verification on 2026-08-27 added the executable, transactional PostgreSQL test `test/sql/identity_access_verification.sql`. It asserts enum catalogs, table RLS flags, table and function privileges, trigger-created pending lecturer identities, the one-time administrator bootstrap, lecturer review, roster normalization, audit writes, aggregate-only administrator metrics, cross-user row isolation, and actual denied calls as `anon` and a non-admin. The test was written before the identity migration, but a database RED and GREEN could not be executed in this environment: `psql`, `postgres`, `pg_prove`, Docker, Podman, Colima, and a global Supabase CLI were absent; there was no local listener, project configuration, database URL, authenticated hosted-project connection, or Supabase MCP connection. `pnpm dlx supabase@latest --help` resolved CLI 2.115.0 but repeatedly timed out downloading its Darwin binary, and a direct official GitHub release download was too slow to complete within the task window. The migration therefore uses the CLI-compatible timestamp filename `20260827133243_identity_access_foundation.sql`, but was created through the documented fallback rather than by a completed CLI invocation. Offline verification passed all 10 Node tests and all 7 Vitest tests; ESLint and the Vite production build exited 0, and `git diff --check` was clean. Before deployment, apply both migrations to a disposable Supabase database and run `psql -X -v ON_ERROR_STOP=1 -f test/sql/identity_access_verification.sql` against that database; do not deploy until that SQL test passes.

Task 7 adds `20260828081147_student_account_activation.sql` as a new immutable migration; no applied migration was edited. It provides `activate_student_account(text)` only to `authenticated`, with `SECURITY DEFINER`, `search_path = ''`, an authoritative `auth.uid()` caller, normalized student ID, and an `auth.users` verified-email/verified-phone match against an unlinked pending roster record. The locked roster selection makes matched activation one-user-only and replay-safe under concurrency. Successful activation changes the existing pending profile to active, changes the protected role to `student`, links/activates exactly one roster row, and writes only the roster ID to the protected audit summary—never a contact value or verification token. Browser activation submits only the normalized student ID and maps all unmatched, linked, and backend failures to one privacy-safe message. The roster form validates and normalizes administrator inputs, requires at least one official contact, and surfaces generic duplicate/server errors.

The infrastructure-free migration contract and the transactional SQL gate now cover authenticated/anonymous grants, unmatched activation denial, verified matched activation, normalized ID, role/status change, linked-row RLS, replay denial, and audit privacy. The Supabase CLI package resolution was retried for this migration but did not emit a file, so the captured UTC CLI-compatible timestamp was used. Live verification remains blocked by the absence of Docker, `psql`, a local Supabase runtime, and dedicated database credentials. Before deployment, apply the migration to a disposable project and run `pnpm test:identity-db`; manually verify anonymous denial, lecturer denial, admin roster addition, unmatched denial, successful matched activation, and second-activation denial. Administrator MFA, verified-contact enrollment UX, device/credential sharing, and browser-location spoofing remain production risks outside this task.

The Task 7 security follow-up identified a contact-takeover path when multiple eligible roster rows shared the same canonical email or normalized phone. The later immutable migration `20260828153338_harden_student_roster_contact_uniqueness.sql` closes it without editing applied history. A mutation-free preflight counts duplicate eligible email and phone groups and aborts with an operator-facing error if cleanup is required. Partial unique indexes then enforce canonical contact uniqueness only for pending, unlinked rows, preserving legitimate active and historical shared contacts. The replacement activation RPC derives confirmed contacts into trusted variables and accepts a requested roster row only through a contact route whose eligible-row count is exactly one; ambiguous and unmatched requests share the same generic SQLSTATE `22023` response. The administrator insertion RPC also maps uniqueness collisions to a generic `22023` response.

Offline contracts cover normalized email collisions, punctuated-phone collisions, ambiguity denial without profile/roster/audit mutation, and the legitimate control where a duplicated email is paired with a unique verified phone. The transactional SQL verifier deliberately drops the candidate indexes inside its rollback-only transaction to prove the RPC still rejects legacy ambiguity. This SQL remains a mandatory live gate: apply all migrations to a disposable database, confirm the preflight either reports zero groups or aborts before mutation with accurate counts, and run `pnpm test:identity-db` before production deployment.

## Remaining risks and next steps

- Browser geolocation is evidence, not proof. Users can share QR URLs, use mock-location/devtools/rooted devices, relay tokens, or lend devices. Code cannot reliably detect all spoofing.
- For higher assurance, use short rotating QR challenges (30–60 seconds), authenticated/enrolled student accounts, device attestation/MDM, campus Wi-Fi or BLE beacon corroboration, server-side velocity/anomaly analysis, and lecturer review. Avoid biometrics unless a separate privacy/legal assessment supports it.
- Location is sensitive personal data. Publish a retention purpose/window, obtain appropriate notice/consent, restrict exports, log lecturer access, encrypt backups, and delete raw coordinates as soon as the audit need expires. Consider retaining only distance/accuracy.
- Add CAPTCHA or an Edge Function/API gateway with IP/device rate limiting. Database uniqueness prevents duplicate attendance but does not prevent request flooding or distributed guessing.
- Add integration tests against local Supabase for RLS (cross-lecturer denial), expired/wrong tokens, boundary/accuracy checks, and concurrent duplicate submissions. Add CI, dependency scanning, secret scanning, and periodic `supabase db advisors`.
- QR tokens are bearer credentials visible to scanners. Closing sessions promptly and rotating challenges reduces replay; the present implementation deliberately preserves a simple static-QR workflow.
