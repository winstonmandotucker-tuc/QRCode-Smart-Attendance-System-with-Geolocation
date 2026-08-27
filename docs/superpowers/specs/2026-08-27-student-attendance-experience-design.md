# TrackAS Student Attendance Experience Design

## Purpose

Build the approved mobile-first student journey inside the existing TrackAS web application. A student scans a lecturer-generated QR code, reviews the class, supplies their identity, permits precise location access, receives a clear verification state, and gets an attendance receipt. The application remains a Vercel-hosted React SPA backed by Supabase Auth, Postgres, RLS, and RPC functions.

## Scope

This phase covers the public student attendance journey and the shared visual foundation it needs. It does not add student accounts, native mobile applications, biometrics, device attestation, dynamic rotating QR codes, offline submission, or a redesign of the lecturer dashboard.

## User flow

1. The lecturer creates a secure attendance session from the existing protected workflow.
2. The generated QR code opens `/attendance?session=<uuid>&token=<bearer-token>` on the student's phone.
3. The page requests limited public session information through `get_attendance_session` and never receives venue coordinates or the token digest.
4. The student sees course code, title, venue, closing time, allowed radius, and a concise location/privacy disclosure.
5. The student enters a full name and matriculation number. Client validation gives immediate accessible feedback, while Postgres remains authoritative.
6. After the student submits, the interface enters a dedicated verification state and requests a fresh high-accuracy browser location.
7. The browser invokes `mark_attendance`. Postgres validates the bearer token, active time window, reported accuracy, calculated distance, and unique course/matriculation constraint atomically.
8. On success, the page renders an attendance receipt using returned server values. It does not redirect to a generic page or expose location coordinates.
9. On failure, the same page presents a safe, actionable message and allows retry when appropriate.

## Visual system

- Mobile-first layout with a centered application surface on larger screens and edge-to-edge usability on small phones.
- TrackAS navy and blue remain the primary brand colors; green is reserved for verified success and red for errors.
- One clear primary action per state.
- Course information appears in a compact summary card, followed by the student form.
- Verification uses a lightweight CSS location indicator and explicit status text; reduced-motion preferences disable nonessential motion.
- Success includes student name, matriculation number, course, and server-recorded time.
- Typography uses the existing system font stack. All text and controls meet WCAG AA contrast targets.

## Component boundaries

- `src/page/Attendance.jsx`: orchestrates session loading, submission, page state, and RPC calls.
- `src/component/AttendanceSessionCard.jsx`: renders public course/session metadata.
- `src/component/AttendanceForm.jsx`: owns controlled identity fields and accessible field-level errors.
- `src/component/LocationVerification.jsx`: renders the location-checking state without owning geolocation logic.
- `src/component/AttendanceReceipt.jsx`: renders immutable success data returned by the server.
- `src/utils/attendance.js`: validates and normalizes student input, maps geolocation/RPC errors, and obtains a fresh browser position through an injectable API.
- `src/index.css`: contains shared TrackAS tokens and responsive/accessibility rules.

Each presentation component receives data and callbacks through props and performs no Supabase calls. `Attendance.jsx` is the sole browser-side coordinator.

## Data contract

`get_attendance_session` continues to return `course_title`, `course_code`, `location_name`, `starts_at`, `ends_at`, and `radius_m`.

`mark_attendance` will return `recorded_at`, `distance_m`, `course_code`, and `course_title`. The migration is amended with an idempotent `create or replace function`; no raw coordinates are returned. The receipt uses this response rather than client time or query-string content.

The submission payload remains:

- `p_course_id`: UUID from the QR URL.
- `p_token`: 256-bit bearer token from the QR URL.
- `p_matric_no`: normalized uppercase identifier.
- `p_student_name`: normalized display name.
- `p_latitude`, `p_longitude`, `p_accuracy_m`: fresh browser geolocation values.

## State model

The page has five explicit states:

- `loading`: session is being validated.
- `invalid`: QR is incomplete, expired, closed, or invalid.
- `ready`: valid session and editable form.
- `verifying`: submit is locked while geolocation and RPC validation run.
- `success`: immutable server-backed receipt.

Errors during submission return to `ready` while preserving form fields. Duplicate attendance is presented as a completed-already message, not as an infrastructure failure. Repeated button presses cannot create parallel requests.

## Accessibility and responsive requirements

- Use landmarks, one page-level `h1`, real `label` elements, and native buttons/inputs.
- Associate field errors with inputs using `aria-describedby` and `aria-invalid`.
- Announce asynchronous validation status with `role="status"` and errors with `role="alert"`.
- Keep keyboard focus visible and move focus to the error summary or success heading after asynchronous transitions.
- Controls have at least a 44 px touch target.
- Support widths from 320 px upward without horizontal scrolling.
- Respect `prefers-reduced-motion`.

## Security and privacy requirements

- Never trust course details, coordinates, time, distance, or success state from URL parameters or local calculations.
- Never log the bearer token, student coordinates, matriculation number, or Supabase error object.
- Request geolocation only after the student presses the submit button.
- Keep the existing HTTPS, RLS, least-privilege grants, digest-only token storage, server time window, atomic uniqueness, and conservative `distance + accuracy <= radius` checks.
- Show a concise disclosure explaining why location is used and that attendance location evidence is retained according to the school's policy.
- Remove coordinates from the browser after the RPC resolves; do not persist them to local storage or application state longer than necessary.

## Testing and acceptance criteria

- Node tests cover normalization, field validation, safe error mapping, and geolocation error mapping.
- Component tests verify loading, invalid, ready, verifying, validation-error, RPC-error, and success states using a lightweight React test setup.
- Migration-level integration tests are documented for wrong/expired tokens, cross-lecturer reads, poor accuracy, out-of-range submissions, duplicate/concurrent submissions, and successful receipt values. They run when a local Supabase instance is available.
- ESLint, the complete test suite, Vite production build, dependency audit, and `git diff --check` must pass.
- Manual checks cover 320 px, 375 px, tablet, and desktop widths; keyboard navigation; denied geolocation; slow geolocation; and a real HTTPS mobile-device scan.

## Deployment

The frontend deploys to Vercel from the repository root. Supabase hosts Auth, Postgres, RLS, and RPC functions. The migration must be applied with `supabase db push` before deploying frontend code that expects the expanded receipt response. Vercel environment variables are limited to `VITE_SUPABASE_URL` and the public publishable key. No secret/service-role key is added to Vercel.
