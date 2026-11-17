# Withdrawals Implementation Plan

> For agentic workers: execute inline with `executing-plans`, using TDD and one independent final code/security reviewer. No implementation subagents.

**Goal:** Implement user withdrawal applications, atomic freezes, manual administration and verified external payouts for Ethereum/BSC USDT/USDC.
**Architecture:** Separate withdrawal modules share the existing funding SQLite connection and transaction boundary. A unified immutable ledger reconciles available/frozen/spent balances. Quote-bound email verification authorizes requests; an authenticated administration surface manages review and payout claims; read-only RPC confirms external transfers. No transaction signing or broadcasting.
**Tech Stack:** TypeScript, Node24+, node:sqlite, existing session/Resend delivery, existing EVM RPC transport, static HTML/CSS/SVG.
**Spec:** `docs/superpowers/specs/2026-11-17-withdrawals-design.md` (user confirmed).

## Global constraints

- Ethereum and BSC only, USDT/USDC identified by configured contract and precision.
- Real balances remain independent of paper capital and paper PnL.
- Exact integer unit strings over API; BigInt calculations; no floating point balance math.
- No real-user database migration, live payout, service interruption or secret logging during development/tests.
- Fees, limits, allowed senders, admin membership and verification configuration explicit; missing configuration disables affected withdrawals.
- Application does not receive signing keys or broadcast transactions.
-20 language dictionaries, Simplified/Traditional separate, Arabic RTL,320px/390px and desktop support.
- Quote lifetime5minutes, withdrawal challenge5minutes and5wrong attempts, resend60seconds; hash-only/code digest storage and independent purposes.
- Manual payout results must be verified; unknown outcomes stay frozen, with no automated refund or resend.

## Review focus

1. Concurrent cancel/claim, retry and verification callback must change cash at most once.
2. A valid historic transfer, mismatched token/sender/recipient/value, wrong chain or reused event must never settle a request.
3. Existing deposits must retain exact balances during migration and continue crediting after money is frozen or spent.
4. Unprivileged users and stale or replayed email/admin challenges must not authorize another account's payout.
5. Browser late responses and form changes must not submit an earlier identity/address/amount; localized display never enters money calculations.

## Files and responsibilities

- `src/shared/withdrawals/{types,validation}.ts`: public contracts, amount/quote/state validation, safe API response parsing.
- `src/server/funding/ledger.ts`: schema/migration, immutable available/frozen/spent entries and reconciliation on the funding DB connection.
- `src/server/withdrawals/{config,store,verification,service,payoutVerifier}.ts`: fee/admin/sender settings, transactional requests, independent challenges, orchestration and read-only receipt matching.
- `src/server/api/{withdrawals,withdrawalAdmin}.ts`: session/owner/Origin/body validation and explicit admin authorization.
- `src/server/funding/{store,application}.ts`, `src/server/index.ts`: ledger integration, startup/shutdown, dependency wiring and admin route.
- `src/client/withdrawals/{api,view,main}.ts`: quote/confirm/verify, records and safe asynchronous action state.
- `src/client/withdrawalAdmin/{api,view,main}.ts`: authorized review, claim and payout registration UI.
- Existing account/funding contracts, drawer, view/styles and all locale catalogs: available/frozen display and withdrawal navigation.
- `tests/withdrawal*.test.ts`, `tests/browser/withdrawals.ts`: temporary-data and read-only network fixtures.

## Task1 — Transactional ledger and withdrawal state

Interfaces:
- `FundingLedger.balance(owner,network,symbol): {availableUnits,frozenUnits,spentUnits}` validates all entries against stored materialized balances.
- `WithdrawalStore.quote(owner,input,policy,now): WithdrawalQuote` computes fee/total and fixes normalized address, contract, amount and policy version.
- `WithdrawalStore.create(owner,quoteId,key,verification,now): Withdrawal` consumes one valid authorization and freezes total in the same transaction.
- `cancel`, `review`, `claim`, `registerTransfer`, `complete` and separately protected `terminate` accept current expected state; idempotent retry returns original result.

Steps:
- [x] Write migration tests using pre-existing deposit rows; assert available balances preserved and migration idempotent; observe RED.
- [x] Implement atomic migration into unified ledger. Roll back on mismatch; never migrate user's real DB in tests.
- [x] Write tests for insufficient funds, precision, quote expiry, immutable fee/address, key/content conflict, two competing withdrawals, rollback, cancel/claim competition and all terminal retry paths; observe RED.
- [x] Implement states from spec, immutable audit and exact BigInt reconciliation. Deposit credit uses the same ledger transaction boundary.
- [x] Run focused tests plus full suite, record evidence, English commit.

## Task2 — Verification, services and protected APIs

Interfaces:
- `WithdrawalConfig` requires per-asset fee/min/max, allowed senders and service admin user IDs; no implicit administrator.
- `WithdrawalVerification.request(owner,quoteId)` sends via existing configured mail transport; `verify` consumes quote-bound challenge within request transaction.
- `PayoutVerifier.verify(request,registration)` returns pending/mismatch/confirmed with canonical event ID and block identity; never sends transactions.
- User endpoints: GET withdrawals; POST quote, verification request, submit and cancel.
- Admin endpoints: GET queue; POST verify-admin, approve/reject, claim, register-transfer and guarded exception resolution.

Steps:
- [x] Add RED tests for cross-owner access, unauthenticated admin, forged roles, Origin, excessive body, absent limits/mail/sender config and local-delivery production refusal.
- [x] Add RED tests for independent purpose, stale/wrong/consumed challenge, rate limits and quote changes; implement secure digests, expiry and audit without exposing codes except isolated local tests.
- [x] Add RED receipt fixtures for failed/unconfirmed/reorg/historical/wrong-chain/asset/source/destination/amount and reused log index; implement verifier.
- [x] Add restart recovery and duplicate polling tests; pending/unknown remain frozen; claim captures chain-height baseline before external sending is permitted.
- [x] Wire initialization/shutdown and authenticated admin route; ensure user APIs never receive other owners' withdrawals or configured credentials.
- [x] Run focused and full tests, English commit.

## Task3 — User and administrator screens

Steps:
- [x] Add client tests for wire parsing, exact totals, escaping, quote invalidation on edits and stale identity responses before implementing views.
- [x] Implement asset/network selection, available/frozen display, address/amount/all input, quote confirmation, email code and final submit; disable invalid/busy submissions.
- [x] Add request details, status timeline and cancel only in permitted states; keep unknown states visibly frozen.
- [x] Implement administrator queue/detail, approve/reject, claim lock, external-wallet instructions and transfer/event registration. No UI action that directly marks complete without receipt verification.
- [x] Use existing account theme, static SVG icons, mobile/fullscreen layouts. Add exact text keys to all20 dictionaries; proofread critical fee/received/total/unknown labels.
- [x] Run existing account, language and QR regressions, English commit.

## Task4 — End-to-end acceptance and review

- [x] Isolated browser: credit fixture → quote → email verify → freeze → admin review → claim → register receipt → pending → confirmed → settle; assert all balances, UI and audit.
- [x] Test reject/cancel refund, no refund after claim, invalid/unknown transfer and ordinary-user admin denial.
- [x] Test320/390/1440px, long address, Simplified/Traditional/English/German/Arabic, retained inputs and keyboard/dialog controls.
- [x] Run `npm run check`, browser suite, production audit and diff check. Never run real payouts or alter live balances for acceptance.
- [x] Independent whole-branch code/security review of implementation; fix material issues with RED→GREEN regression and rerun required gates.
- [x] Document configuration, manual payout checklist, migration/backup procedure, recovery and current limitations. English commit and authorized push; private configuration and database remain ignored.

## Execution and activation

Implement inline in the existing feature branch after plan review. Worktree contains earlier uncommitted funding and UI changes: preserve them; record baseline before edits and distinguish pre-existing findings. Do not mix unrelated fixes or claim the entire legacy funding subsystem was audited solely by reviewing withdrawals.

Implementation can be complete while production withdrawal remains disabled. Activation requires explicit real fee/limit/admin/sender settings, actual mail/HTTPS and project-operated acceptance. Existing receiving addresses alone do not authorize arbitrary payouts from any wallet.
