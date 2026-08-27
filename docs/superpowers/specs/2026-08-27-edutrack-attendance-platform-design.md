# EduTrack Attendance Platform Design

## Purpose

Expand TrackAS into a secure, single-school EduTrack Attendance platform with three deliberately separated experiences: administrator, lecturer, and student. The React application is deployed to Vercel over HTTPS. Supabase hosts authentication, PostgreSQL, Row Level Security (RLS), Storage, audit data, and privileged attendance operations.

The design prioritizes reliable attendance evidence, privacy minimization, accessible workflows, maintainable role boundaries, and a polished Clear Academic visual system. It does not claim that browser GPS can prove physical identity or completely prevent device and location spoofing.

## Product scope

### Administrator

- Institution-wide operational dashboard.
- Invite-only administrator access; no public administrator registration.
- Lecturer registration review, approval, suspension, and access restoration.
- Student roster import, activation state, suspension, and privacy-safe account support.
- Institution branding: name, logo, sign-in artwork, landing artwork, theme colors, contact details, and approved privacy/restriction text.
- Attendance policy: default session duration, QR rotation interval, GPS radius, acceptable GPS accuracy, retention period, and anomaly thresholds.
- Live-session monitoring, attendance analytics, exception review, and restricted exports.
- Immutable audit history for role, access, branding, policy, attendance correction, and export actions.

### Lecturer

- Approved account sign-in and password recovery.
- Personal dashboard showing only owned courses and sessions.
- Schedule a class using course information, start/end time, venue, and geofence.
- Set the geofence using the device's fresh current location or an adjustable map pin.
- Generate, present, print, download, share, rotate, and close a QR attendance session.
- Review, search, and export attendance for owned classes.
- Submit traceable corrections without deleting original attendance evidence.

### Student

- One-time account activation matched against the administrator-managed school roster.
- Sign-in using a verified school email or phone flow.
- Scan a short-lived QR, confirm the class, provide fresh GPS evidence, and receive a receipt.
- View personal attendance history and submit a correction request.
- No access to other students, raw class geofences, lecturer data, or administrative analytics.

## Selected architecture

### Vercel frontend

- Deploy the existing Vite/React SPA to Vercel.
- Use the Vercel HTTPS production origin when constructing QR URLs; never encode localhost or `127.0.0.1` in production QR codes.
- Configure SPA rewrites so deep links such as `/attendance` and `/admin/security` load correctly.
- Expose only `VITE_SUPABASE_URL` and the Supabase publishable key.
- Apply a restrictive Content Security Policy and standard security headers through deployment configuration.
- Do not place a Supabase secret key or service-role credential in any `VITE_*` variable.

### Supabase backend

- Supabase Auth manages administrator, lecturer, and student sessions.
- PostgreSQL stores profiles, roles, roster identities, courses, sessions, attendance evidence, settings, branding metadata, anomalies, correction requests, and audit events.
- RLS is enabled on every exposed table.
- Authorization uses a protected role table or application metadata managed only by privileged backend code. User-editable metadata is never used for authorization.
- Privileged mutations are exposed through narrowly scoped database functions or authenticated Edge Functions with explicit role and ownership checks.
- Supabase Storage contains administrator-managed public branding assets in a dedicated bucket. Upload MIME type, dimensions, size, and ownership are validated; executable formats are rejected.

### Deployment environments

- Local development and production use separate environment files and redirect allowlists.
- Production Supabase Auth site URL is the Vercel production domain.
- Preview deployments use explicitly allowed preview patterns only when required.
- Database changes remain migration-driven and reproducible.

## Identity and authorization model

The application roles are `admin`, `lecturer`, and `student`.

- The first administrator is bootstrapped through a controlled database/admin procedure. Additional administrators are invited by an existing administrator.
- Lecturer self-registration creates a `pending` account. Pending, rejected, and suspended lecturers cannot enter protected lecturer routes or create sessions.
- Administrator approval records approver, timestamp, and optional decision note.
- Students cannot freely claim a student ID. Activation must match a roster record and complete an institution-approved email or phone verification.
- Every protected route performs a real Supabase session/user check, then loads authoritative role and account status.
- Frontend route guards improve UX but never replace RLS or backend authorization.
- Role changes invalidate or refresh sessions so stale authorization claims do not remain active.
- Administrator accounts require MFA before privileged actions in the production target.

## Data model

### Core identity tables

- `profiles`: one row per authenticated user with display name, contact metadata, status, and timestamps.
- `user_roles`: protected mapping from user to one platform role.
- `lecturer_profiles`: lecturer-specific department, staff identifier, approval state, approver, and approval timestamp.
- `student_roster`: official student identifier, name, approved contact fingerprint or address, enrollment status, and optional linked Auth user.

### Attendance tables

- `courses`: institution course metadata and owning lecturer.
- `class_sessions`: scheduled time window, venue label, encrypted or protected geofence coordinates, radius, QR digest/rotation state, status, and owner.
- `attendance_records`: student identity, session, server time, GPS evidence, calculated distance, accuracy, verification result, and device-risk fingerprint hash where lawful.
- `attendance_corrections`: append-only correction request and decision history. Original records are not silently overwritten.
- `attendance_anomalies`: rule identifier, severity, session/student reference, evidence summary, review status, and reviewer.

### Administration tables

- `institution_settings`: single-school identity, contact, timezone (`Africa/Freetown`), and approved operational defaults.
- `branding_settings`: logo/hero asset references, theme tokens, welcome content, and publication version.
- `privacy_settings`: student-facing disclosure, location retention, export rules, and policy version.
- `audit_events`: actor, action, target type/id, server timestamp, correlation identifier, before/after summary, and network/session context where appropriate.

Foreign keys, check constraints, bounded text lengths, unique constraints, indexes, and server timestamps enforce invariants independently of the UI.

## Attendance and QR lifecycle

1. An approved lecturer creates a class session for a course they own.
2. The lecturer selects **Use my current location** or adjusts a map pin. Browser location must be fresh, within the configured accuracy threshold, and explicitly confirmed before storage.
3. The backend creates a high-entropy attendance token and stores only a cryptographic digest.
4. The frontend renders a production URL containing the session identifier and bearer token.
5. During an active session, the lecturer can:
   - present the QR fullscreen;
   - print a clean QR sheet;
   - download a PDF containing course, venue, expiry, and privacy-safe instructions;
   - use the Web Share API or copy the secure link;
   - rotate the QR immediately;
   - close the session.
6. Students sign in, scan the current QR, and submit a fresh location reading.
7. One atomic backend operation validates account status, roster identity, token digest, rotation/version, server time, GPS accuracy, distance, duplicate constraint, and rate limits.
8. A successful response returns a privacy-safe receipt. Raw token material is never logged.
9. Closing or rotating a session invalidates previous QR material.

Printed/PDF QR codes cannot rotate after printing. They therefore use a shorter, explicit expiry and are intended for supervised display. Fullscreen projection uses rotating codes and is the preferred anti-sharing mode.

## Anti-abuse and identity limitations

The system combines several signals rather than pretending one control is conclusive:

- One attendance record per student and class session, enforced by a database unique constraint.
- Signed-in, roster-linked student identity.
- Short-lived rotating QR codes for projected sessions.
- Fresh, high-accuracy GPS evidence checked server-side using the conservative `distance + accuracy <= radius` rule.
- Submission rate limits by session, account, and coarse network/device signal.
- Detection of many student accounts using the same device-risk identifier, impossible travel, repeated denied attempts, low-accuracy patterns, and abnormally rapid sequential submissions.
- Lecturer/admin anomaly review with evidence and audit logging.
- Optional institution policy requiring the lecturer to show the QR only inside the room.

Browser geolocation can be spoofed on compromised devices, and a physically present student can still assist an absent friend with credentials. Code alone cannot eliminate these risks. The recommended controls are supervision, short rotating QR windows, roster-linked accounts, anomaly review, institutional policy, and—only if justified later—managed-device attestation. Facial recognition is excluded by default because it creates disproportionate biometric privacy, bias, consent, and breach risk.

## Branding and content management

The Clear Academic visual direction uses bright neutral surfaces, EduTrack navy, accessible blue primary actions, emerald verified states, amber review states, and restrained motion.

Administrators can stage and preview branding changes before publishing them. Supported changes include:

- institution display name and short name;
- logo, favicon, sign-in artwork, registration artwork, and landing hero image;
- primary/secondary colors within contrast-safe limits;
- welcome heading and concise supporting copy;
- support contact and approved policy links;
- student GPS/privacy disclosure and attendance restrictions.

Uploads are resized/optimized, stripped of unnecessary metadata, checked for allowed MIME type and size, and stored with non-guessable names. SVG and HTML uploads are rejected unless sanitized by an audited server process. Published branding references a version so clients can update consistently without partially applied settings.

## Page inventory

### Public and student

1. Branded landing page.
2. Student sign-in and one-time activation.
3. Student QR/session validation.
4. Identity and GPS check-in.
5. Verification/duplicate/error states.
6. Attendance receipt and personal history.
7. Correction request and privacy information.

### Lecturer

1. Registration, pending approval, login, recovery, and MFA enrollment where required.
2. Lecturer dashboard.
3. Course and class scheduler.
4. Geofence picker/current-location confirmation.
5. Active QR session control.
6. Print, PDF, share, fullscreen, rotation, and closure states.
7. Attendance register, anomaly review, correction decisions, and exports.

### Administrator

1. Secure sign-in and MFA challenge.
2. School overview and system health.
3. Lecturer approval and account management.
4. Student roster import, validation report, activation, and status management.
5. Live sessions and institution attendance analytics.
6. Branding preview/editor and asset library.
7. Attendance, GPS, QR, retention, and privacy policies.
8. Security anomaly queue and immutable audit viewer.

All pages include purposeful loading, empty, success, error, offline, permission-denied, and session-expired states.

## Privacy and retention

- Collect precise location only when a student submits attendance or a lecturer explicitly captures a geofence.
- Never perform continuous tracking.
- Explain the purpose before requesting browser permission.
- Avoid returning raw geofence coordinates to students.
- Restrict location evidence to authorized staff with a legitimate review purpose.
- Default to retaining precise student location evidence for 90 days, then delete or reduce it to non-identifying verification metadata unless law or school policy requires otherwise.
- Audit exports and administrative access to sensitive records.
- Provide documented correction and account/data support processes.
- Do not expose secrets, bearer QR tokens, raw coordinates, phone numbers, or complete student identifiers in logs.

The institution remains responsible for adopting an appropriate attendance/privacy policy and complying with applicable Sierra Leone law. The application must make retention and disclosure configurable rather than presenting legal assumptions as guarantees.

## Error handling and observability

- Map backend failures to stable, user-safe error codes and messages.
- Use correlation IDs for server operations without logging sensitive payloads.
- Retry only idempotent reads and clearly safe operations.
- Prevent parallel attendance submissions and duplicate administrative decisions.
- Present recoverable next actions for denied GPS, weak accuracy, expired QR, offline state, unapproved lecturer, suspended account, and expired session.
- Keep sensitive operational logs in Supabase/approved monitoring, not browser console output.
- Surface health summaries to administrators without exposing infrastructure secrets.

## Security controls

- RLS and explicit grants on every table/function.
- Ownership checks for every lecturer operation.
- Protected role data and MFA for administrators.
- Rate limits for authentication, QR lookup, attendance submission, exports, and invitations.
- CSRF-resistant patterns for any cookie-backed server routes; the current token-based SPA avoids implicit cookie authorization for database calls.
- Strict validation for all text, identifiers, dates, coordinates, files, pagination, sorting, and export filters.
- Parameterized SQL only.
- Output encoding and React-safe rendering; no administrator-authored raw HTML.
- Short session/token lifetimes, session revocation for suspension or role change, and secure recovery flows.
- Content Security Policy, clickjacking protection, MIME protections, referrer policy, permissions policy, and HTTPS/HSTS at deployment.
- Dependency pinning, lockfile checks, secret scanning, migration review, Supabase advisors, and automated tests in CI.

## Testing and verification

### Automated

- Unit tests for validation, role/permission decisions, QR state, geofence calculations, privacy-safe error mapping, and export filtering.
- Component tests for every primary loading/error/empty/success state.
- Database integration tests for cross-role and cross-owner denial, pending/suspended access, duplicate/concurrent attendance, QR rotation/expiry, inaccurate/out-of-range GPS, audit creation, and branding upload authorization.
- End-to-end tests for administrator approval, student activation, lecturer scheduling, active QR check-in, print/PDF generation, and session closure.
- Accessibility tests and keyboard flows.
- Production build, lint/type checks, dependency audit, migration verification, and Supabase security/performance advisors.

### Manual

- Real iPhone Safari and Android Chrome QR scans against the Vercel HTTPS domain.
- GPS allowed, denied, unavailable, stale, and low-accuracy scenarios in Sierra Leone.
- Projection, printing, PDF, Web Share, and copy-link workflows.
- Responsive checks from 320 px mobile through desktop.
- MFA recovery, administrator bootstrap, session revocation, and account suspension.

## Delivery sequence

1. Role/status schema, RLS, administrator bootstrap, and protected routing.
2. Clear Academic design system, branded public/auth shell, and stable application navigation.
3. Administrator lecturer approval and student roster management.
4. Student activation and authenticated attendance identity.
5. Lecturer scheduling/geofence workflow and hardened QR lifecycle.
6. Print, PDF, share, fullscreen, and rotating QR controls.
7. Administrator analytics, branding, policies, anomaly review, and audit UI.
8. Vercel deployment/security headers, production Auth URLs, real-device verification, and operational documentation.

Each phase must leave the application deployable and tested. Existing attendance functionality remains available until its replacement passes migration and end-to-end verification.

## Acceptance criteria

- Production QR URLs open from external phones over HTTPS.
- Administrators, lecturers, and students cannot read or mutate data outside their defined role and ownership scope.
- Administrators are invite-only and privileged actions are audited.
- Lecturers require approval before protected access.
- Students activate against the roster and cannot record attendance twice for one session.
- QR rotation, expiry, GPS accuracy, geofence distance, and session state are validated server-side.
- Lecturer QR controls support fullscreen, print, PDF, share/copy, rotate, and close.
- Administrators can safely preview and publish branding without uploading executable content.
- Precise location is collected only during explicit attendance/geofence actions and follows the configured retention policy.
- All required automated checks pass, Supabase reports no unresolved security errors, and remaining advisor warnings are documented with justification.
