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

## Checks and production build

```bash
pnpm test
pnpm lint
pnpm build
pnpm preview -- --host 127.0.0.1
pnpm audit --prod
supabase db advisors
```

Production requires HTTPS for browser geolocation. Configure Supabase Auth Site URL/redirect allow-list and SMTP, retain RLS, and reproduce the security headers from `vercel.json` if not deploying on Vercel.
