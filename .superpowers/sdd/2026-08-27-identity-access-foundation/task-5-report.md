# Task 5 report — approval-aware staff authentication

## Implementation

Lecturer registration now normalizes full name, email, and phone data, validates bounded name/contact values, requires a 12-character password, and reports password mismatch before any API request. A ref-backed submit lock prevents parallel registration requests. The form provides one live error summary with field-linked messages and safe backend fallback text.

Successful registration goes to `/account/pending` with an ephemeral confirmation state. It presents email confirmation and administrator approval as separate requirements, without treating browser state as authorization. Existing pending accounts still use the provider-backed review page.

Login calls `signInWithPassword`, then awaits `useAccess().refresh()`. `refresh()` returns only the same validated authoritative row that the provider publishes. Routing uses its role/status through `resolvePostLoginDestination`; it accepts only exact local role allowlist entries, rejects external/malformed/wrong-role/unexpected paths, and never uses return intent as authorization. Login failures use one generic non-enumerating message.

Added `AuthLayout` and Clear Academic auth styles with existing local assets, responsive layout, accessible focus states, 44px controls, semantic heading/landmark structure, meaningful logo alt text, and decorative side-art alt text.

## TDD evidence

`test/validation.test.js`, `test/auth-pages.test.jsx`, and the provider refresh-result test were written before their corresponding changes. The validation test initially failed because the new exports did not exist. A return-intent regression test later failed because `/lecturer/unexpected` was accepted; replacing prefix matching with exact allowlisting made it green.

The initial Vitest RED could not load because the host's Rollup native module had an incompatible macOS signature. Tests ran with a temporary, ad-hoc-signed copy of the bundled Node runtime; no project dependencies or source files were altered to address that environment issue.

## Verification

- Focused auth/provider Vitest: 35/35 passed.
- Focused Node validation: 6/6 passed.
- Full `pnpm test`: 28 Node tests and 84 Vitest tests passed.
- `pnpm lint`: exit 0.
- `pnpm build`: completed and emitted fresh `dist/index.html` and assets at 03:05 local time; its normal final summary was not returned by this host's terminal wrapper.
- `git diff --check`: exit 0.

No deploy or push was performed. The existing disposable-database verification gate from Task 1 remains outside this task.
