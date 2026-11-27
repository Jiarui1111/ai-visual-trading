# Security Review: Admin Manual Credit

**Security-sensitive:** Yes — authenticated admin endpoint and user balance ledger mutation.
**Scope:** `src/server/api/admin.ts`, `src/server/admin/queryService.ts`, `src/server/funding/store.ts`, `src/server/funding/ledger.ts`, shared funding validation, and the admin/account views.

## Review

| OWASP area | Result | Evidence |
| --- | --- | --- |
| A01 Broken access control | Pass | Mutation requires an authenticated admin session, same-origin request, valid CSRF token, and an existing target user. Actor ID comes from the authenticated server-side session, never the request body. |
| A02 Cryptographic failures / sensitive data | Pass | Existing admin cookie/session protections remain in force. Credit audit rows contain no password, session token, wallet key, or fabricated chain transaction. |
| A03 Injection | Pass | Funding queries use parameterized SQL. User-provided amount, reason, network, symbol, and request ID are validated before mutation. Rendered user/admin content is HTML-escaped. |
| A04 Insecure design | Pass | Manual credits are a distinct record type and table; they do not masquerade as confirmed deposits. Balance ledger entry and audit record are committed in one SQLite transaction. |
| A05 Security misconfiguration | Pass | The change adds no new listener, origin, dependency, or public unauthenticated endpoint. |
| A06 Vulnerable components | Pass | `npm audit --omit=dev`: 0 vulnerabilities. |
| A07 Identification and authentication failures | Pass | New write endpoint relies on the existing admin authentication and CSRF flow; no credentials or authentication behavior changed. |
| A08 Software and data integrity failures | Pass | A UUID request ID is persisted as an idempotency key. A replay with identical fields returns the original entry; reuse with changed fields conflicts. Amounts are converted to integer base units using configured asset precision. |
| A09 Logging and monitoring failures | Pass | Each entry records admin ID/name, user ID, network, symbol, units, before/after balances, reason, time, and unique operation ID. |
| A10 Server-side request forgery | N/A | The feature does not fetch a user-controlled URL or make network requests. |

## Verification

- `npm run typecheck` — passed.
- `npm run build` — passed.
- `git diff --check` — passed.
- `npm audit --omit=dev` — 0 vulnerabilities.
- Tests were not run.

**Review status:** Pass; no deferred security findings.
