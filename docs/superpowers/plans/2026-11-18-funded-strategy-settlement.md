# Funded Strategy Settlement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking. Execution method is subject to the user's selection after reviewing this plan.

**Goal:** Connect confirmed deposits, internal strategy transactions and manual external withdrawals through an auditable, atomic account ledger.

**Architecture:** Store new funded strategy allocations, task state, cash, positions, orders and settlement in the existing funding SQLite database. Keep observations and legacy virtual runs separate; they cannot create withdrawable balances. A repository interface allows existing quote, AI and amount calculation code to execute against funded storage without making on-chain trades.

**Tech Stack:** TypeScript, Node.js >=24.5, node:sqlite, existing BigInt amount utilities, existing HTML/CSS client and isolated Chrome regression harness. No new product dependencies.

**Spec:** [充值余额与策略交易结算设计](../specs/2026-11-18-funded-strategy-settlement-design.md)

## Global Constraints

- 每次买入、卖出的手续费均为成交额的 0.3%，滑点均为 0.5%。不额外添加估算 Gas。
- 已结算的利润和亏损影响最终可提现余额。项目方承担向用户支付账面盈利所需的实际资金。
- 每位用户使用项目方控制的独立收款地址，避免共享地址的充值归属不明。
- 继续支持 Ethereum、BSC 上已配置并核验合约的 USDT、USDC；不增加 Solana 充提。
- 运行中的资金统一显示为「策略占用」，不能同时用于提现。
- 无持仓且停止完成后，剩余策略现金一次性回到原网络、原币种的可用余额，其中包括已结算盈亏。
- 历史虚拟运行的本金和盈利没有真实充值来源，不能迁入真实可提现余额。
- 同一策略的全部资金变动在 funding.sqlite 的同一个事务内提交；事务中不调用外部 API。
- One selected settlement network/asset per run; no implicit swaps or cross-chain pooling. Stablecoin accounting uses the spec's 1:1 USD convention.
- Preserve 5% entry budget, one active strategy per user, one open position per strategy, 10% stop loss, 20% take profit, 60-minute maximum holding and 30-second risk checks.
- Public address pools only; no private keys, automatic sweeps or automatic external payouts. Do not edit live databases or private configs during development.
- English commits; organized TypeScript modules. New client copy in simplified/traditional Chinese and English, explicit English fallback for other catalogs.

## Review Focus

1. Concurrent start and withdrawal must never claim the same available balance; Task 2 tests both orderings and independent SQLite connections.
2. Committed start/fill/sale/settlement followed by process termination must recover exactly once; Tasks 3 and 4 reopen the database at these boundaries.
3. An exit request arriving during a quote request must prevent new entries and must not sell a replacement position; Tasks 3 and 4 test delayed promises and competing exit controls.
4. Zero, overlarge, excess-precision, 18-decimal and mixed-asset amounts must not mint or silently lose funds; Task 1 tests literal integer results and rejected inputs.
5. Concurrent address allocation and exhausted pools must not expose another user's address or miss the first deposit; Task 5 tests allocation persistence, scan heights and duplicate imports.

## File responsibilities

- `src/shared/fundedStrategy.ts`: funded task metadata, selected settlement asset, account/control views and runtime validators' input types.
- `src/server/funded/amounts.ts`: exact native-unit / micro-unit conversion.
- `src/server/funded/schema.ts`: additive funding-database migrations only.
- `src/server/funded/ledger.ts`: strategy cash and cost movements, realized P&L and reconciliation.
- `src/server/funded/strategyStore.ts`: funded task registry, allocation, controls and final release in one transaction.
- `src/server/funded/tradingStore.ts`: previews, fills, positions, sales and risk state keyed by task ID.
- `src/server/trading/repository.ts`: storage contract used by entry workflow and risk monitor.
- `src/server/funded/runtime.ts`: funded runtime composition and persistent exit controls.
- `src/server/funding/addressPool.ts`: public address import and one-time user assignment.
- `scripts/import-funding-addresses.ts`: offline controlled address import.
- `scripts/check-funded-migration.ts`: read-only legacy-task and balance preflight report.
- Existing funding/strategy API, service, composition and client files are changed only where needed by the tasks below.

## Shared implementation contracts

Use existing `FundingNetwork`, `FundingSymbol`, `StrategyTask`, quote/plan/fill/sale types and exact amount algorithms where applicable.

Define in `src/shared/fundedStrategy.ts`:
- `SettlementAsset = {network: FundingNetwork; symbol: FundingSymbol; decimals: 6|18}`.
- `FundedTask = StrategyTask & {funding: SettlementAsset; control: 'run'|'sell'|'stop'; settledAt: string|null}`.
- `FundedAccountView = {kind:'funded'; taskId:string; funding:SettlementAsset; account:PaperAccountSnapshot; allocatedUnits:string}`. The nested account is an internal calculation-compatible view; it is not a deposit or a separate source of funds.
- `FundedStartInput = {amount:string; network:FundingNetwork; symbol:FundingSymbol; idempotencyKey:string}`.
- Add optional `fundedAccount:FundedAccountView` to `StrategyDetail`; never infer funded status from `paperAccount` or client-submitted metadata. Legacy runs omit it. Funded UI reads this explicitly; raw observations remain separate.

Define `TradingAccountRepository` in `src/server/trading/repository.ts` using the existing public signatures of `PaperAccountStore`: `snapshot`, `getPreview`, `savePreview`, `fill` and its `exits` methods (`context`, `snapshot`, `setRisk`, `fail`, `assess`, `sell`). Reuse existing method parameter/return types rather than duplicating them. All funded methods validate task ownership/state or use an owner-bound instance.

Define `FundedStrategyStore` methods:
- `start(owner:string,input:FundedStartInput,now:number):{task:FundedTask;created:boolean}`.
- `get(owner:string,id:string):FundedTask`, `list(owner:string):FundedTask[]`, `unfinished():FundedTask[]`.
- `requestControl(owner:string,id:string,control:'sell'|'stop',key:string,now:number,positionId?:string):FundedTask`.
- `completeSell(id:string,positionId:string,now:number):void` resumes only if no stop request superseded it.
- `settle(owner:string,id:string,now:number):FundedTask` requires stop, no position and quiescent execution.
- Registry state/sample methods used by the existing service have the same signatures as `StrategyStore`; share them through an explicit registry interface.

Use prefixed funded tables keyed by task ID; never reuse the legacy single-account `id=1` tables across users. Each public write owns one transaction; lower-level ledger helpers never begin nested transactions.

---

### Task 1: Exact money conversion and strategy ledger

**Files:** Create `src/server/funded/{amounts,schema,ledger}.ts`, `src/shared/fundedStrategy.ts`, `tests/fundedLedger.test.ts`; modify `src/server/funding/ledger.ts` only to expose supported transfer hooks without changing existing deposit/withdrawal semantics.

**Interfaces:** `unitsToMicros(units:string,decimals:6|18):{micros:bigint;remainderUnits:bigint}`, `microsToUnits(micros:bigint,decimals:6|18):string`. `FundedLedger` accepts the existing funding `DatabaseSync`; `balance(taskId:string)` returns exact cash, cost and signed realized P&L; `reconcile(taskId:string):void` throws on any mismatch.

- [x] Write tests: `microsToUnits(1000000000n,18)` equals `'1000000000000000000000'`; converting `'1000000000001'` at 18 decimals yields `1n` micro and `1n` remainder. Reject signed/decimal/malformed native units. Replayed identical events do nothing; conflicting event IDs throw. Negative cash, cross-task events and precision loss fail.
- [x] Run `node --experimental-strip-types --test tests/fundedLedger.test.ts`; confirm expected missing-function/behavior failures.
- [x] Implement additive schema and BigInt-only ledger. Retain native-unit wallet dust. Record movement kind, task/order IDs, time, before/after amounts; reconciliation includes wallet allocation/release and trade P&L. Reject out-of-range values before converting to the existing safe-integer calculation types.
- [x] Run the focused tests, then `npm run check`; inspect all failures.
- [x] Commit: `feat: add exact funded strategy ledger`.

### Task 2: Atomic allocation, registry and final release

**Files:** Create `src/server/funded/strategyStore.ts`, `tests/fundedStrategyStore.test.ts`; modify `src/server/funded/schema.ts`, `src/server/funding/ledger.ts`, and introduce the registry interface in `src/server/strategy/service.ts`.

**Interfaces:** Implement the `FundedStrategyStore` contracts above over the same database connection used by `FundingStore`. Allocation decreases wallet available and creates funded task/cash atomically. `settle` zeroes strategy cash, returns it to original wallet asset and records an immutable release once.

- [x] Write literal-balance tests: deposit 1,000, allocate 1,000 => wallet 0 / strategy 1,000. Second allocation and a competing 1,000 withdrawal fail. Reverse the ordering: existing withdrawal freeze prevents allocation. Repeat start key returns same task; key with another asset/amount conflicts.
- [x] Write release tests: unpriced/open position cannot settle; flat stop returns exactly remaining cash; duplicate settlement adds nothing; another user cannot stop/read/settle the task. Invalid asset configuration and unavailable funding reject start. Run against two connections to one temporary SQLite database.
- [x] Run `node --experimental-strip-types --test tests/fundedStrategyStore.test.ts`; verify failures before implementation.
- [x] Implement task creation, limits, controls, allocation and release in single database transactions. Stop controls are monotonic. Do not represent strategy allocations as completed withdrawals or increase the existing `spent` counter for trades.
- [x] Run focused tests and `npm run check`.
- [x] Commit: `feat: allocate funded strategy capital atomically`.

### Task 3: Funded buy/sell repository

**Files:** Create `src/server/trading/repository.ts`, `src/server/funded/tradingStore.ts`, `tests/fundedTradingStore.test.ts`; modify `src/server/trading/entryWorkflow.ts`, `riskMonitor.ts`, and `src/server/observation/runner.ts` where concrete legacy store types are referenced.

**Interfaces:** `FundedTradingStore(funding:FundingStore,registry:FundedStrategyStore,owner:string,taskId:string)` implements `TradingAccountRepository`; legacy `PaperAccountStore` continues to satisfy it. Reuse `buildBuyPlan` and `evaluateExit`, with funded snapshot/preview IDs stored per task.

- [x] Write tests using fixture quotes and independently checked balances: entry price for 2 USD is 2.01; exit price for 2 USD is 1.99. Assert fees at 30 bps, exact quantity/cash changes, net sale proceeds and signed P&L. Buy budget includes fee. Do not calculate expected results with the production amount helpers.
- [x] Add stale/future quote rejection, insufficient cash, duplicate proposal/fill/sale, mismatched pool and task ownership tests. Stop or sell control before fill must block entry. Concurrent auto/manual exits close one position once. Force a transaction failure after cash mutation and verify no partial position/order remains.
- [x] Run `node --experimental-strip-types --test tests/fundedTradingStore.test.ts`; confirm failures.
- [x] Implement funded repository transactions and replace concrete legacy types with the repository interface. Preserve market evidence validation and policy values; no chain transaction submission.
- [x] Reopen the database after committed buy and sale; replay IDs and verify unchanged balances and preserved closed-position history. Run `npm run check`.
- [x] Commit: `feat: execute internal trades against funded strategy accounts`.

### Task 4: Persistent runtime controls, recovery and composition

**Files:** Create `src/server/funded/runtime.ts`, `tests/fundedRuntime.test.ts`; modify `src/server/strategy/{service,runtime}.ts`, `src/server/funding/application.ts`, `src/server/index.ts`, `src/shared/strategy.ts`, `src/shared/observationValidation.ts`, and add `src/shared/fundedValidation.ts`.

**Interfaces:** `createFundedRuntimeFactory(directory:string,funding:FundingStore,registry:FundedStrategyStore,dependencies:Dependencies):(task:FundedTask)=>StrategyRuntime`; export the current runtime dependencies type. Runtime accepts a separate funded trading repository; observations cannot initialize its cash. Funded detail includes validated `fundedAccount`.

- [x] Write tests with delayed quote promises: sell control blocks entry, sells only targeted current position and resumes scanning; stop supersedes sell and never resumes. Timeout retains exit request and position. Persisted requests survive process restart.
- [x] Add crash/reopen tests after allocation, buy, sale and release; no duplicate cash or new 1,000 default. Failed initialization releases only when flat and execution is quiescent. An inconsistent ledger blocks new trading with visible error. Restore does not launch legacy tasks as funded.
- [x] Run `node --experimental-strip-types --test tests/fundedRuntime.test.ts`; confirm failures.
- [x] Implement composition under explicit `FUNDED_STRATEGIES_ENABLED=true` (default false). No active legacy run may coexist with a funded run for the same user. Runtime reads authoritative database controls at write boundaries, rather than only in-memory flags. Preserve old mode when disabled, clearly labeled.
- [x] Validate funded detail and selected asset at client/API boundaries. Run `npm run check`, including existing lifecycle and legacy runtime tests.
- [x] Commit: `feat: recover funded strategies and persist exit controls`.

### Task 5: Independent public receiving address pool

**Files:** Create `src/server/funding/addressPool.ts`, `scripts/import-funding-addresses.ts`, `tests/fundingAddressPool.test.ts`; modify `src/server/funding/{store,service,configuration}.ts`; modify existing `src/server/api/funding.ts`, shared funding types/validators and example configuration documentation.

**Interfaces:** `AddressPool(funding:FundingStore)`; `import(network:FundingNetwork,addresses:string[],actor:string,now:number):{added:number}`; `allocate(owner:string,network:FundingNetwork,afterHeight:number,now:number):Binding`. `FundingService.allocate(owner:string,network:FundingNetwork):Promise<Binding>` obtains validated head before the database transaction; binding and claim commit together before response.

- [x] Write tests for two users/two networks, concurrent same-user allocation, duplicate/invalid address import, exhausted pool and no reuse after assignment. A bound address's old cursor/height never resets. A deposited event after the saved initial height is credited once after restart; events before the boundary are not silently credited.
- [x] Run `node --experimental-strip-types --test tests/fundingAddressPool.test.ts`; confirm failures.
- [x] Implement allocation from public addresses, import existing unique bindings and preserve funding scans. Fixed configured bindings remain supported. Address pool readiness must not depend on static `receivers.length`; asset readiness and a user's allocated address are separate checks.
- [x] Add authenticated POST allocation endpoint with strict Origin/network validation and rate limiting. Import CLI uses explicit file path and dry-run default, validates all input before writes, and never accepts keys or seeds. No RPC URL or identity data in logs.
- [x] Run focused tests, funding API/service regressions and `npm run check`.
- [x] Commit: `feat: assign independent deposit addresses from a public pool`.

### Task 6: Funded strategy API and mobile user flow

**Files:** Modify `src/server/api/strategy.ts`, `src/client/workspace/{api,main,view,portfolio}.ts`, `src/client/workspace/styles.css`, `src/client/account` funding view modules, `src/client/i18n/source.ts` and catalogs; create `tests/fundedStrategyApi.test.ts`, `tests/fundedStrategyView.test.ts`.

**Interfaces:** Start POST accepts `FundedStartInput` only in funded mode; add `POST /api/strategy/tasks/:id/sell` with `{idempotencyKey:string;positionId:string}`. Stop continues existing endpoint semantics; funded stop control is idempotent. UI reads server-provided mode/assets/available balances and validated funded detail, not local default capital.

- [x] Write API tests: unauthenticated 401, another owner's task denied, foreign Origin 403, invalid network/symbol/amount/key rejected, zero wallet disallows start, repeated sell produces one persistent control. Responses do not expose internal DB paths or another user's address.
- [x] Write view tests: wallet 1,000 can allocate at most 1,000; insufficient available balance disables start; selecting asset preserves other balances; funded screens do not say virtual/nonwithdrawable. Display internal settlement/no on-chain token ownership and release-on-stop terms. Legacy screens retain virtual disclosures. Malicious symbol/email remains escaped.
- [x] Run both new test files and observe failures.
- [x] Implement funding source selection, current wallet/strategy allocation and correct fee confirmation; show sell separately from stop. Sell disables during requested exit, stop remains available to supersede it. Reuse identity race guards; polling/language changes must preserve input and prevent duplicate submission.
- [x] Add native simplified/traditional Chinese and English labels, explicit English fallbacks in remaining catalogs. Preserve strict catalog keys/placeholders and RTL. Run `npm run check`.
- [x] Commit: `feat: connect funded account controls to the trading workspace`.

### Task 7: Migration preflight, end-to-end accounting and security review

**Files:** Create `scripts/check-funded-migration.ts`, `docs/资金策略运行说明.md`, `docs/verification/2026-11-18-funded-settlement.md`, `tests/fundedRecovery.test.ts`, `tests/browser/fundedStrategy.ts`; modify `tests/browser/workspace.ts` to invoke isolated funded coverage.

**Interfaces:** Preflight is read-only by default, explicitly given database paths; reports counts/inconsistencies and active legacy task IDs without modifying balances. Migration backup/apply is an explicit offline operation; never convert legacy balances to funded cash. Document exact startup/shutdown sequence and rollback restrictions after funded settlements exist.

- [x] Write preflight tests: nonempty legacy activity blocks switch, stopped legacy balances are not imported, missing/corrupt input fails without writes. Verify databases reopen unchanged on a failed migration.
- [x] Write isolated end-to-end tests: confirmed deposit -> allocation -> buy -> manual sale -> stop -> exact wallet return -> withdrawal freeze -> external receipt verification. Repeat event/request IDs; assert all ledger totals. Loss and profit both affect released balance; unrealized value cannot fund withdrawal. Cover restart after each committed boundary.
- [x] Run new tests to observe failures, then implement preflight/reporting and complete integration gaps. Never connect live market/RPC/email for these checks.
- [x] Add browser flows at 320/390/1440px and RTL, including empty address pool, insufficient funds, rejected start with draft retention, delayed sell, quote expiry/read failure, cancel confirmation, identity switch and finished settlement. Capture screenshots in the existing temporary artifact directory.
- [x] Run `npm run check`, `npm run test:browser`, `npm audit --omit=dev` and `git diff --check`; inspect every result. Perform the security-review skill checklist on API/database/config changes and one independent whole-change code review. Fix Critical/Important findings with focused regressions; document remaining limitations.
- [x] Record verification evidence, exact mode configuration and remaining deployment inputs (public address pool, RPC, email, withdrawal sender policies). Commit: `test: verify funded settlement recovery and operational controls`.
- [x] Push the reviewed commits to the current feature branch. Leave private configs, live balances and mode enablement unchanged unless separately instructed after review.

## Self-review and handoff

- Spec sections 1–4: Tasks 1–4 and 6; section 5: Task 5; section 6: Tasks 2–4 and 7; sections 7–10: Tasks 4, 6 and 7.
- Each Review Focus condition has a specified failure/regression test above.
- No implementation step requires an unprovided receiving private key, a live deposit or an external payout.
- The plan preserves fee/slippage and the approved release-on-stop behavior; it does not enable the funded mode as a side effect of installing the code.
- Recommended execution: native in this session, task by task, with one independent final review and dedicated security checks. This keeps tightly related ledger/runtime interfaces consistent while retaining independent review before use.

Implementation completed with a single final-review fix pass. Sell requests additionally bind the displayed position ID; stop uses a server-only idempotency namespace. Final evidence and deferred polish items are recorded in `docs/verification/2026-11-18-funded-settlement.md`. Mode enablement and live configuration remain unchanged.
