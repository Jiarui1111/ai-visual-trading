# Paper Entry Account Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Implement the approved first two paper-trading steps with a persistent account, bounded SIZE preview and a testable atomic buy ledger, while runtime automatic execution remains disabled until RISK exits exist.

**Architecture:** Share the existing SQLite connection under ObservationStore; isolate pure amount arithmetic, GMGN quote collection, storage transactions and workflow orchestration. Add optional shared contracts and render real paper-account state separately from fictional replay. No public write endpoint.

**Tech Stack:** TypeScript, Node.js >=24.5.0, SQLite, esbuild; no new runtime dependencies.

**Spec:** docs/superpowers/specs/2026-10-29-paper-entry-account-design.md

## Global Constraints

- 前后端 TypeScript、Node.js >=24.5.0、SQLite 和 esbuild，无新增运行依赖，无 demo 命名。
- Runtime preview only; automated fills disabled pending exit monitoring, no real wallet/API trade calls.
- paper-entry-v1: initial 1000 USD; cash budget 5% times 0.60/0.24; liquidity cap 0.25%; minimum budget 5 USD; fee 0.30%; adverse slippage 0.50%; one open position; quote <=60s; proposal <=20min.
- Integer micro-USD, 12-decimal price, 18-decimal quantity with BigInt core. No silent cash reset, no fake marks/profit.
- All ledger writes atomic, server-owned plan immutable, same proposal fills at most once; old observations/replay remain readable.

## Review Focus

1. Duplicate fill after a crash or newer account version returns the recorded fill without spending again.
2. A forged or stale quote, mismatched pool/token, or mutated plan cannot authorize a buy.
3. Failure after partial SQL work rolls back cash, position, order and ledger together.
4. Current paper balances never appear as historical balances; optional old fields remain compatible.
5. Preview-only runtime cannot create a fill through config, restart or GET requests; quote failure does not erase CHIEF evidence.

## Task 1: Amounts, policy and quote contract

Files: create shared/paperTrading.ts, shared/paperTradingValidation.ts; server/trading/policy.ts, amounts.ts; sources/gmgn/quote.ts; tests/paperAmounts.test.ts, paperQuote.test.ts.

Interfaces: PaperQuote contains GMGN tokenId/poolAddress/fetchedAt/pricePicoUsd/liquidityMicros; PaperBuyPlan contains IDs, policy, immutable run, quote, accountVersion, cashBeforeMicros, budgetMicros, notionalMicros, feeMicros, debitMicros, pricePicoUsd, quantityAtoms. buildBuyPlan(run,quote,account,now): PaperBuyPlan; invalid inputs throw safe PaperTradingError codes.

- [x] Write tests for a $1000 account, factor .6, $30 all-in cap; fee/slippage/quantity conserve cash, factor .24 shrinks to $12, low liquidity/minimum budget rejects.
- [x] Run tests and observe missing implementation failures.
- [x] Implement versioned constants and deterministic integer arithmetic; validate actual proposed run with existing shared validators and current evidence checks. Reuse the GMGN queue for fresh info quotes with strict identity and amount checks.
- [x] Test malformed prices, subprecision values, quote age >60sec/future, proposal age >20min, pool/token mismatch and missing data; typecheck and full suite. Commit `Add deterministic paper entry sizing and quote validation`.

## Task 2: Persistent account and atomic entry ledger

Files: create server/storage/paperAccountStore.ts; extend observationStore.ts; tests/paperAccountStore.test.ts.

Interfaces: PaperAccountStore(db) initializes once; snapshot(): PaperAccountSnapshot; savePreview(run,quote,now): PaperBuyPlan; fill(planId,now): PaperFill; latest previews and fills read from DB. ObservationStore.paper owns this store on the same connection.

- [x] Write failing tests for initialization exactly once, cash = initial + ledger deltas, persisted preview/fill, duplicate fill, one position, account-version mismatch and stale quotes.
- [x] Run RED; implement parameterized tables, unique constraints and transactions. Rebuild amounts from the stored immutable run/quote, never caller-provided plan amounts.
- [x] Prove rollback by a SQLite trigger aborting a later write; file restart preserves cash/quantity and duplicate fill identity. No constructor/test-only destruction hooks.
- [x] Typecheck and full suite; commit `Persist paper accounts and atomic idempotent buy fills`.

## Task 3: Runtime SIZE preview, read-only snapshots and UI

Files: create server/trading/entryWorkflow.ts, client/observation/paper.ts; modify runner/index/shared validators/client render/root index/styles; tests/paperEntryWorkflow.test.ts, paperView.test.ts and API tests.

Interfaces: PaperEntryWorkflow.prepare(run,signal): Promise<PaperEntryResult>; only proposed runs call quotes. Runner optionally calls it after CHIEF; snapshot includes paperAccount. Result status preview/blocked with reason and optional saved plan summary. No runtime call to fill().

- [x] Write RED tests for proposed→fresh quote→persisted SIZE preview, no_trade/blocked→zero quote calls, quote failure→preserved CHIEF plus blocked SIZE, and cancellation→no fill.
- [x] Wire production factory to preview workflow and persistent account; emit SIZE/FILLS states; validate optional nested paper fields while preserving old runs.
- [x] Add account/preview markup with escaped names, precise fee/slippage labels, no invented equity, and clear current-versus-history distinction. Extend API checks to reject all writes.
- [x] Full suite, build, browser desktop/mobile/replay; English commit `Show paper account and live entry previews without automatic fills`.

## Task 4: Review and delivery

- [x] Security checklist and audit; independently review entire branch once; fix important findings with RED→GREEN and full suite.
- [x] Read-only real GMGN quote smoke and startup in an isolated test DB; never create fills in the user's running DB.
- [x] Update running guide/full spec/status and verification record; clean diff, English commits and authorized push main; report the still-disabled automatic execution boundary.

## Execution record

User authorized implementation of the first two steps. User explicitly confirmed the initial experimental parameters. Inline execution follows existing session authorization; one independent whole-branch review will be requested. No unfinished execution framework helpers are assumed; task commits and a manual ledger track work.


Completed inline with one independent whole-branch review and one RED→GREEN repair pass. All review findings fixed. Verification and exact runtime boundaries: [verification record](../../verification/2026-10-29-paper-entry-account.md). No production fills or user-database test writes.
