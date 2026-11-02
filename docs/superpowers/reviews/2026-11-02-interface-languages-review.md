# Interface languages review

## Scope

Base `fe01c30`, implementation `c5b4c11` and follow-up globe/browser coverage. One independent read-only review by `interface_languages_review`; no second review. Requirements:20 languages, separate Chinese scripts, live preference switching, mobile and RTL, unchanged identity/task ownership and financial protocol. Native-language proofreading is a separate acceptance step.

## Findings and resolution

| Finding | Grade | Resolution |
| --- | --- | --- |
| Risk rows classified translated text using Chinese patterns; failed/unknown results lost warning colors | Important | Explicit danger/warning tone from candidate/check/judgment/event state; original AI prose no longer drives row colors. All20-language render regression observed RED, then GREEN. |
| Saved scan dropdown inserted Simplified Chinese status labels | Minor in review; Important for acceptance | The requested UI language coverage explicitly includes these fixed labels and Traditional Chinese. Translated and escaped labels, covered by the same render regression. |

No remaining deferred code findings. Translation fluency/terminology still requires human proofreading before market-specific release.

## Security review

Security-Sensitive: YES (account UI/API error copy, user amount input). Reviewed by independent agent `interface_languages_review`.

OWASP categories checked:10/10.

| Category | Assessment |
| --- | --- |
| A01 Access control | Existing ownership and identity invalidation preserved |
| A02 Cryptographic failures | No credential, cookie or encryption changes |
| A03 Injection/XSS | Runtime interpolation escaping retained; dictionaries validated as text with matching placeholders |
| A04 Insecure design | Amount normalization delegates range/precision validation to the existing validator; action/request guards retained |
| A05 Misconfiguration | CSS uses existing static whitelist and security headers |
| A06 Vulnerable components | Production dependency audit:0 vulnerabilities |
| A07 Authentication | Existing session/auth flow preserved |
| A08 Integrity | Saved locale whitelist, dictionary shape and placeholder tests |
| A09 Logging | No relevant new logging paths |
| A10 SSRF | No new outbound server requests |

No new exploitable security findings. This review does not claim a full audit of pre-existing authentication, deployment or logging. Original AI/evidence/history content intentionally remains untranslated. Device tests cover layout and state, not complete screen-reader acceptance or all physical devices.

## Verification

- `npm run check`:160 tests, typecheck and build.
- `npm run test:browser`:20 languages across workspace, office, public/auth views;320/390/1440px; draft, selected role, original event, search/Escape/focus, persistence and cross-tab synchronization. Existing registration/session race/start retry/ownership/logout/Google regression retained.
- `npm audit --omit=dev`:0 vulnerabilities.

Tests use isolated accounts/services and temporary data. No live market/model calls or real-account database mutations.
