# Paper Risk Exits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement inline, task by task.

**Goal:** Complete opt-in automatic paper buy/monitor/sell loop with persistent risk observations and honest account UI.
**Architecture:** Pure exit arithmetic, shared optional contracts, atomic sell storage, independent abortable monitor sharing GMGN queue, production lifecycle wiring. No write API.
**Tech Stack:** TypeScript, Node >=24.5, SQLite, esbuild; no new dependencies.
**Spec:** docs/superpowers/specs/2026-10-29-paper-risk-exits-design.md

## Global Constraints

- Existing entry policy unchanged; paper-exit-v1: stop loss 10%, take profit 20%, maximum hold 60min, check interval 30sec, sell fee .3%, adverse slippage .5%, quote <=60sec.
- PAPER_AUTO_EXECUTION defaults false; true permits only new proposals after successful monitor startup; no history replay, real orders or wallet access.
- Integer micro-USD, 12-decimal price, 18-decimal quantity, BigInt arithmetic; safe integer boundaries and one position.
- Preserve old database, records and initial deposit; all financial changes atomic/idempotent; no user DB test mutations.

## Review Focus

1. Late cancellation and shutdown prevent new fills; both loops finish before DB close.
2. A successful buy cannot be recorded as a mere preview if persisting the event fails.
3. Sell retries after restart/second position never add cash twice.
4. Old account responses remain valid; profitable balances may exceed initial capital; totals include all sales, not only recent records.
5. Quote unavailable/stale/illiquid/switched-pool never manufactures a successful exit or current profit.

## Task 1: Pure exit policy and contracts

Files: shared/paperTrading.ts, paperPolicy.ts; new server/trading/exits.ts; tests/paperExits.test.ts.
Interfaces: evaluateExit(position, quote, poolAddress, now): PaperExitAssessment; assessment contains policy, quote, position identity, exact net value/profit and reason hold/stop_loss/take_profit/max_hold.
- [ ] Write and observe RED for exact fee/slippage amounts, exits, holding, freshness/identity, low liquidity and extreme decimals.
- [ ] Implement contracts/policy/arithmetic; run tests/typecheck; commit.

## Task 2: Atomic sales, migration and risk persistence

Files: storage/paperAccountStore.ts, new storage/paperExitStore.ts; tests/paperExitStore.test.ts.
Interfaces: store.exit.context(): token/pool/current position; .check(quote,now,execute): assessment/sale; .fail(code,now); store.snapshot includes sales, realizedPnlMicros, risk. Store.fill persists matching source-run fill result atomically.
- [ ] RED→GREEN migration, buy/sell/re-entry, profit balances, duplicate sell, rollback, restart, aggregate totals and changed position protection.
- [ ] Parameterized SQL and shared connection; no async transactions; full check; commit.

## Task 3: Monitoring, opt-in runtime and validation

Files: new trading/riskMonitor.ts; runner.ts, index.ts, config.ts, lifecycle.ts, shared validators; tests/paperRiskMonitor.test.ts, paperEntryWorkflow.test.ts, serverLifecycle.test.ts.
Interfaces: PaperRiskMonitor.start/stop/checkOnce/enter, accountSnapshot; runner invokes enter only after completed scan persistence. Monitor constructor config receives enableAutoExecution, quote source, store, now.
- [ ] RED→GREEN enabled buy→monitor→sell, disabled orders, no overlapping checks, abort after quote, restart and error recovery; lifecycle waits both loops even on failure.
- [ ] Wire production same GMGN client, strict boolean config and validators for new fields; preserve old responses; full check; commit.

## Task 4: UI, verification and delivery

Files: client/observation/paper.ts, render.ts; README, runtime guide, current spec and verification record; tests/paperView.test.ts.
- [ ] RED→GREEN account PnL, stale/failed marks, buy/sell history, filled vs preview labels and escaped names; historical/replay isolation.
- [ ] Desktop/mobile browser with isolated data, full check, audit/security checklist, one independent whole-branch review and one repair pass.
- [ ] Update docs and plan, English commits; authorized push main. Do not enable local automatic orders or restart user's server during verification.
