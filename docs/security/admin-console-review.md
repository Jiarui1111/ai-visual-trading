# Administrator Console Security Review

**Scope:** The administrator console implementation in plan `docs/superpowers/plans/2026-11-26-admin-console.md`.

**Security-sensitive:** Yes — standalone credentials, sessions, authorization, financial records and withdrawal operations.

## OWASP review

| Category | Result | Review notes |
| --- | --- | --- |
| A01 Broken Access Control | Pass | `/api/admin/*` is intercepted before ordinary withdrawal routes; each API requires the separate admin session. Payout actions additionally resolve the immutable configured actor ID, require the existing withdrawal allowlist and reuse its service authorization. |
| A02 Cryptographic Failures | Pass | Passwords use scrypt with constant-time comparison; unknown usernames perform dummy scrypt work. Cookies contain random session tokens while SQLite stores token digests. Admin secret, credential file and SQLite data are restricted to the service account. |
| A03 Injection | Pass | Search and filter SQL values use prepared statements. User-controlled UI strings are HTML-escaped before insertion; explorer hosts are fixed by validated network values. |
| A04 Insecure Design | Pass | No default account, self-registration, balance editing, manual deposit crediting, key custody or forced payout completion. Withdrawal writes preserve the existing state machine and two-person exception resolution. |
| A05 Security Misconfiguration | Pass | Invalid/missing admin config fails closed. Mutations require exact configured Origin and CSRF. Cookies are HttpOnly and SameSite=Strict, Secure for HTTPS, scoped to `/api/admin`; responses are no-store. |
| A06 Vulnerable Components | Pass | `npm audit --omit=dev`: 0 vulnerabilities. No new runtime dependencies were added. |
| A07 Identification and Authentication Failures | Pass | Username/password login is separate from normal user login; sessions expire after eight hours, logout revokes them, login attempts are persisted and rate-limited. |
| A08 Software and Data Integrity Failures | Pass | Admin config is strict versioned JSON and rejects symlinks; payout evidence and state changes are delegated to existing verified services. No untrusted serialized objects are executed. |
| A09 Security Logging and Monitoring Failures | Pass | Admin login success/failure, throttling and logout are recorded. Withdrawal state transitions continue to use the existing audit log. Passwords, session tokens and verification codes are not logged. |
| A10 SSRF | Pass | Admin APIs do not accept arbitrary URLs. Chain RPC and explorer targets come from existing validated server configuration or fixed client mappings. |

## Data exposure and operational boundaries

- User, deposit and withdrawal lists are cursor-paginated with a maximum of 50 rows per API page; the UI requests 25. Deposit queries read only confirmed ledger entries.
- Deposit and withdrawal list rows mask receiver addresses. Full withdrawal receiver details are available only to an authenticated administrator.
- Withdrawal request reasons, bounded audit events, and capped attempt/observation history are returned only from the detail endpoint.
- Payout handling retains email verification, configured allowlisting, state-conflict protections and two-distinct-admin exception review. This application does not broadcast or sign transfers.
- Production database access, browser interaction, automated tests and deployment were not performed as part of this review.

## Findings

No Critical or High findings identified in the static review. The independent reviewer identified one minor login throttling issue: oversized credentials were counted but skipped the rate-limit lookup. This was fixed by applying the bounded username/requester throttling check before size rejection.

The reviewer also asked whether every admin must map to an existing identity user. This is intentional: withdrawal email verification and the existing payout allowlist are tied to that identity, as required by the approved design and documented provisioning flow. Configuration changes are loaded on restart; each authenticated request checks the current in-memory configured actor, so removed or remapped actors cannot authorize after restart. Admin SQLite sidecars reside under the private `0700` data directory.

Automated tests were intentionally not run under the workspace instruction; implementation verification used typecheck, build and diff checks.

**Review status:** PASS — static review; automated coverage remains unverified.
