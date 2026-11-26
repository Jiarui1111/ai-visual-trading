# Withdrawal implementation verification

> Historical verification of the previous chain-assisted withdrawal flow. It does not verify the current manual payout implementation. The current behavior is documented in `docs/提现运行说明.md`.

## Implemented scope

User-confirmed spec and implementation plan dated2026-11-17. Ethereum/BSC USDT/USDC, exact integer unit accounting, atomic quote-bound request authorization/freezes, administrator verification/review/claim, external-wallet transfer registration and read-only canonical receipt settlement. No private keys, automatic broadcasts or real payouts.

Existing pending funding/UI changes in this branch were preserved and included as prerequisites. No real configuration or user balances were modified during withdrawal implementation/testing. Real withdrawal remains fail-closed without explicit HTTPS, production email, admins, allowed senders and asset policies.

## Evidence

- `npm run check`:196 passed,0 failed; typecheck and build passed.
- `npm run test:browser`:isolated quote → email verification → freeze → admin verification → review → claim → external transfer fixture registration → confirmation → settlement, plus existing funding/QR/auth/task/20-locale/mobile regressions.
- Production dependency audit:0 vulnerabilities.
- Inspected mobile screenshots for confirmation amounts/full address, frozen/request status and administrator queue.
- New targeted tests cover migration/corruption rollback, exact available/frozen/spent reconciliation, failed late writes, code purpose/expiry/lockout, cancel vs claim, owner isolation, duplicate requests/events, late identity responses, persistent file restart and exceptional dual-approval release.

## Independent code and security review

One read-only review by `withdrawal_security_review`. Critical0; Important3; no second review. Reproductions used in-memory data, never real DBs or live payouts.

| Finding | Fix and regression |
| --- | --- |
| Asynchronous failed-transaction evidence could release a replacement transfer's frozen funds | Transaction now requires proof for the current registered hash. A new registration invalidates the old proposal. RED stale-B-evidence/current-C-release test → GREEN with cash frozen. |
| Oldest100 open admin cases could starve later confirming payouts and block direct operations | Dedicated fair confirming queue with persisted last-check ordering; admin pagination; direct lookup for claim/resolve. RED later-confirming selection test → GREEN; checked entries rotate. |
| Replacement registration overwrote prior transfer history | Immutable request/hash/index/actor/time attempts plus appended verification observations; admin expandable history. RED prior-registration-history test → GREEN. |

Fixes completed in one pass with regression tests, full suite and browser rerun. No deferred code findings from that review. Translation work remains as the explicit limitation below.

## OWASP scope

| Category | Assessment |
| --- | --- |
| A01 Access control | Session, owner, Origin, configured admin and session-bound second verification on sensitive actions |
| A02 Cryptographic failures | Independent HMAC code digests, one-use challenges, no signing key ingestion; volatile secret/grants deliberately invalidate on restart |
| A03 Injection | Parameterized SQL; text/attribute escaping; static icon markup |
| A04 Insecure design | Frozen/available/spent ledger and immutable quote; review findings above fixed |
| A05 Misconfiguration | Missing/insecure production settings disable withdrawals |
| A06 Components | Production audit0 vulnerabilities |
| A07 Authentication | Expiry, attempt limits, purpose isolation, resend limits and bound quote/session grants |
| A08 Integrity | Receipt identity/event uniqueness, canonical confirmation checks, stale-proof and history findings fixed |
| A09 Monitoring | Persisted state audit, immutable transfer registrations, verification outcomes |
| A10 SSRF | Mail endpoint fixed; RPC destinations originate only in trusted server configuration |

This is not an assurance of full live funding deployment readiness. Trusted RPC correctness, operators not sending duplicate external transactions, fee choices, actual mail delivery, secure deployment and project-operated small-value acceptance remain operational responsibilities. Unknown/no-hash payouts stay frozen; exception release only accepts canonical failed registered payouts and two distinct administrators.

## Languages and deployment

Simplified Chinese, Traditional Chinese and English withdrawal copy is complete as first-pass UI wording. Existing translated concepts are reused in other languages; some new long text retains English fallback pending language review. Dictionary completeness tests do not certify native-language fluency.

No real withdrawal configuration was created or enabled in that earlier implementation. See `docs/提现运行说明.md` for the current manual payout workflow. Development verification did not spend real funds or consume live model/RPC quotas.
