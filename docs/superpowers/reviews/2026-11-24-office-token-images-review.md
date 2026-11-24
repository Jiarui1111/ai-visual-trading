# Office token images review

## Security review

**Security-sensitive:** Yes — token image URL validation and Content Security Policy changed.

**Reviewed:** 2026-11-24

**OWASP categories checked:** 10/10

| Category | Result | Notes |
| --- | --- | --- |
| A01 Broken Access Control | N/A | No authorization or account access changes. |
| A02 Cryptographic Failures | N/A | No sensitive data or cryptography changes. |
| A03 Injection | PASS | Image URL and symbols are HTML-escaped; no URL is interpolated into script or CSS. |
| A04 Insecure Design | PASS | Images are optional display metadata and do not affect execution or accounting. |
| A05 Security Misconfiguration | PASS | `img-src` allows only `self`, `data:`, and GMGN apex/subdomains; other CSP directives are unchanged. |
| A06 Vulnerable Components | PASS | `npm ci` reported 0 vulnerabilities. |
| A07 Authentication Failures | N/A | No authentication changes. |
| A08 Data Integrity Failures | PASS | Persisted image URLs are validated; absent URLs remain valid for existing records. |
| A09 Logging and Monitoring Failures | N/A | No logging or monitoring changes. |
| A10 SSRF | PASS | This change only renders browser images. URL normalization accepts HTTPS GMGN hosts and does not add server-side image fetching. |

**Independent review:** No findings. The reviewer confirmed URL host restrictions, HTML escaping, matching CSP scope, legacy-record compatibility, and metadata propagation through paper and funded buy/position/sell paths.

**Security review status:** PASS

## Verification

- `npm run typecheck` — passed.
- `npm run build` — passed.
- `git diff --check` — passed.
- Tests were not added or run per the repository task instruction.
