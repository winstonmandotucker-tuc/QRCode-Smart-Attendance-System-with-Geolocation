# TrackAS — secure QR attendance with geolocation

TrackAS is a React/Vite attendance application backed by Supabase Auth and Postgres. Lecturers create time-bounded QR attendance sessions; students submit a matriculation number, name, and browser-reported location. The server-side database function—not URL parameters or browser code—validates the QR token, session window, distance, accuracy, and duplicate constraint.

Read [SECURITY_AUDIT.md](SECURITY_AUDIT.md) for the architecture, threat model, evidence, migration guidance, verification results, residual geolocation limitations, and production checklist.

## Stack

- React 18, React Router 7, Vite 6
- Tailwind CSS 3 and DaisyUI 4
- Supabase JS 2, Auth, Postgres, PostgREST/RPC, and RLS
- Leaflet/React Leaflet with OpenStreetMap/Nominatim
- `qrcode.react`, React Hot Toast, and FileSaver
- ESLint 9; Vercel-compatible SPA and security-header configuration

There is no custom Node server. Security-critical behavior is implemented in the committed Postgres migration.

## Student experience

The legacy public attendance flow below remains available until its authenticated replacement is delivered. The current identity foundation also includes an authenticated student activation flow: an administrator adds one normalized roster entry with a verified school email or phone, and the signed-in student enters only their student ID at `/student/activate`. The database—not the browser—derives the caller from `auth.uid()`, requires at least one uniquely identifying verified contact route among eligible pending roster rows, and atomically binds the account, activates it, assigns the `student` role, and audits the result. CSV roster import and authenticated QR check-in are deferred.

Before applying `20260828153338_harden_student_roster_contact_uniqueness.sql`, operators must resolve any duplicate canonical email or normalized phone routes among pending, unlinked roster rows. The migration aborts before mutation and reports the number of duplicate email and phone groups; it deliberately does not rewrite or choose among ambiguous records. Active and historical rows may retain shared contacts.

1. A lecturer signs in, creates a class, selects the venue, and generates a secure QR code.
2. The student scans the code and opens the mobile attendance page in their browser—no installation or student account is required for this release.
3. TrackAS validates the session with Supabase, shows the trusted course details, and asks for the student's name and matriculation number.
4. Location is requested only after submission. Supabase checks the token, server time, GPS accuracy, distance, and duplicate constraint.
5. A successful submission displays a receipt containing the server-recorded time and course identity.

Browser geolocation is evidence rather than proof of presence. Review `SECURITY_AUDIT.md` before production use, especially the recommendations for rotating QR codes, enrolled student accounts, device controls, rate limiting, and location-data retention.

## Local setup

Prerequisites: Node.js 20 or 22 LTS, pnpm 11, Docker, and Supabase CLI 2.x.

```bash
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env.local
supabase start
supabase db reset
```

Set the URL and browser-safe publishable key printed by `supabase status`:

```dotenv
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=your_local_anon_or_publishable_key
```

Then run:

```bash
pnpm dev -- --host 127.0.0.1
```

Open `http://127.0.0.1:5173`. Register a lecturer; local confirmation mail appears in the Supabase local mail UI shown by `supabase status`. There are no shared or committed test credentials.

For a hosted project, link it and apply the migration with `supabase db push`, then use its project URL and publishable key. Never expose a secret/service-role key in any `VITE_` variable.

## Identity access operations

Apply all committed migrations, including the forward-only `20260828180000_mfa_admin_lifecycle_student_intent.sql`, with:

```bash
supabase db push
```

Bootstrap the first administrator only through a controlled database session as `postgres`; the function is not available to browser roles:

```sql
select public.bootstrap_first_admin('<existing-auth-user-uuid>', 'Administrator name');
```

Lecturer registration at `/registerLecturer` submits the constrained `lecturer` provisioning intent and remains pending until an active administrator approves it in **People and access**. Student registration and sign-in are available at `/student/register` and `/student/login`; a new student is provisioned only as a pending student candidate and must confirm an Auth contact before `/student/activate` can bind the authoritative roster entry. The activation page never accepts email or phone as a free-form proof.

Every administrator read of protected PII and every privileged administrator RPC now requires both an active `admin` database role and an AAL2 Supabase Auth session. Enroll and challenge an administrator MFA factor in Supabase Auth before opening an administrator workspace. An AAL1 or unavailable assurance result fails closed in the browser with an MFA-required screen and sign-out action; database RLS/RPC checks independently deny it. In **People and access**, an AAL2 administrator can suspend or restore a lecturer through a confirmed, audited action; the database permits only `active → suspended` and `suspended → active` transitions.

The new account-intent trigger applies only to future Auth users. It does not infer or backfill roles for existing unclassified accounts. Before enabling the new student journey in production, inventory those accounts and explicitly classify or remove them using a reviewed, deployment-specific procedure; do not use editable Auth metadata as a role source. Keep Auth confirmation, Site URL, redirect allow-list, and password policy configured in Supabase.

## Checks and production build

```bash
pnpm test
pnpm lint
pnpm build
pnpm preview -- --host 127.0.0.1
pnpm audit --prod
supabase db advisors
```

Before deployment, run the transactional database authorization gate against a disposable database after migration application:

```bash
IDENTITY_TEST_DATABASE_URL='postgresql://...' \
IDENTITY_DB_VERIFY_CONFIRM=identity-access-test-database \
pnpm test:identity-db
```

Production requires HTTPS for browser geolocation. Configure Supabase Auth Site URL/redirect allow-list and SMTP, retain RLS, and reproduce the security headers from `vercel.json` if not deploying on Vercel.

## Identity/access release gate

The identity and access foundation is verified locally with the bundled Node.js 24.19.0 and pnpm 11.19.0 runtime. The Task 8 hardening migration contract, focused UI tests, lint, build, and full test gate must all pass before release; the exact current outcomes are recorded in `SECURITY_AUDIT.md`. The production build retains one non-blocking Vite chunk-size advisory; code-splitting is a follow-up performance improvement.

Before deploying, use a disposable Supabase project—not production—for the live authorization gate:

```bash
supabase link --project-ref YOUR_DISPOSABLE_PROJECT_REF
supabase db push
IDENTITY_TEST_DATABASE_URL='postgresql://USER:PASSWORD@HOST:PORT/DATABASE' \
IDENTITY_DB_VERIFY_CONFIRM=identity-access-test-database \
pnpm test:identity-db
```

Then, in clean browser sessions, verify anonymous and wrong-role route denial, pending-lecturer confinement, active lecturer/student/admin role boundaries, AAL1 administrator denial and AAL2 administrator access, immediate suspended-user denial after refresh/session update, administrator lecturer approval/suspend/restore and roster addition, and unmatched/matched/replayed student activation. Remove only the specifically created disposable test users and roster rows afterwards. Run `supabase db advisors` in that linked project and resolve advisor errors before release. No test credentials belong in this repository.
