# User Configurable Strategy Parameters Implementation Plan

> **For agentic workers:** Execute this plan task by task in the current session. Keep the implementation in TypeScript and preserve the repository's existing module boundaries.

**Goal:** Let users set stop loss, take profit, and maximum holding time before starting a strategy, then persist and apply that exact configuration for the run.

**Architecture:** Add a shared validated exit-policy snapshot to strategy tasks. Persist it in both funded task payloads and the legacy strategy table, pass it through runtime construction into exit evaluation, and include the snapshot in each exit assessment so replay validation is stable. Expose controls in the workspace start form and show the saved values in active/completed task views.

**Tech Stack:** TypeScript, Node.js SQLite, existing server-rendered HTML and workspace client.

**Spec:** `docs/superpowers/specs/2026-11-26-user-configurable-strategy-parameters-design.md`

## Global Constraints

- Defaults: stop loss 10%, take profit 20%, maximum hold 60 minutes.
- Bounds and increments: stop loss 1–30% by 1%; take profit 1–100% by 1%; maximum hold 5–1,440 minutes by 5 minutes.
- Exit monitoring remains on the fixed 30-second interval.
- Fee (0.3%), slippage (0.5%), liquidity limits, quote freshness, capital limits, and other safety controls remain server-owned and unchangeable by request input.
- Existing task and ledger history remains unchanged; old task records receive compatibility defaults only when read.
- Only this feature's source and documentation are in scope; do not create or run tests unless requested. Verify compilation with the existing build command.

## Review Focus

- Missing or malformed client values use defaults only when omitted; malformed supplied values are rejected at the API boundary.
- Reusing an idempotency key with different policy values returns `idempotency_conflict`.
- Existing persisted tasks and exit assessments remain replayable under their historical policy values.
- A restored running task keeps its saved policy rather than adopting future defaults.
- User input cannot override fee, slippage, or the 30-second monitor interval.

---

### Task 1: Shared Policy Snapshot and Validation

**Files:**
- Modify: `src/shared/strategy.ts`
- Modify: `src/shared/fundedStrategy.ts`
- Modify: `src/shared/paperTrading.ts`
- Create or modify: `src/shared/paperExitValidation.ts`

**Interfaces:**
- Define `ExitPolicySnapshot` with `version`, `stopLossBps`, `takeProfitBps`, and `maximumHoldMs`.
- Define a shared immutable default and validator/parser for API values. Do not include fee, slippage, or polling interval in this input type.
- Add the saved snapshot to `StrategyTask` and to `PaperExitAssessment`.

- [x] Add types and pure parsing with defaults for omitted input and rejection for bad ranges/steps.
- [x] Update exit assessment validation to validate the assessment's own policy snapshot and trigger reason against it, preserving validation of all existing monetary and quote fields.

### Task 2: Persist Policy With Every Strategy Run

**Files:**
- Modify: `src/server/strategy/store.ts`
- Modify: `src/server/funded/strategyStore.ts`
- Modify: `src/server/api/strategy.ts`
- Modify: `src/server/strategy/service.ts`

**Interfaces:**
- Extend strategy creation/start inputs with the parsed `ExitPolicySnapshot`.
- Preserve `StrategyStore.create(owner, amount, key, now)` compatibility through an optional policy argument defaulting to the shared default.
- Funded start input carries the policy snapshot and persists it in the task JSON payload.

- [x] Add an idempotent SQLite migration for a nullable legacy strategy task policy column; interpret null rows using the compatibility default.
- [x] Persist policy during funded and non-funded starts; include it in idempotency conflict checks.
- [x] Validate request policy before checking or mutating balances so invalid input cannot allocate funds.
- [x] Return the saved policy on task list/detail responses and ensure restore passes it unchanged.

### Task 3: Apply Snapshot During Exit and Replay

**Files:**
- Modify: `src/server/strategy/runtime.ts`
- Modify: `src/server/funded/runtime.ts`
- Modify: `src/server/trading/riskMonitor.ts`
- Modify: `src/server/trading/exits.ts`
- Modify: `src/server/funded/tradingStore.ts`
- Modify: `src/server/funded/eventReplay.ts`
- Modify: `src/server/storage/verifyPaperAccount.ts`

**Interfaces:**
- `createStrategyRuntimeFactory` continues accepting `StrategyTask`; the task's validated `exitPolicy` is the source of per-run exit values.
- `evaluateExit(position, quote, poolAddress, now, manualStop, policy)` consumes the task snapshot for stop loss, take profit, and max hold. The fixed monitor interval and entry execution constants remain global.

- [x] Thread the task policy through account factory, risk monitor, exit evaluation, and sale creation.
- [x] Ensure every hold/sale assessment contains the same policy snapshot used to compute its reason.
- [x] Update event replay and account verification to use assessment snapshots; keep legacy assessments compatible with the original `paper-exit-v1` defaults.

### Task 4: Workspace Controls and Run Snapshot Display

**Files:**
- Modify: `src/client/workspace/api.ts`
- Modify: `src/client/workspace/view.ts`
- Modify: `src/client/workspace/main.ts`
- Modify: `src/client/workspace/styles.css`
- Modify: locale files under `src/client/i18n/locales/` where required by the existing localization contract.

**Interfaces:**
- `startTask(amount, idempotencyKey, asset?, exitPolicy?)` posts the selected policy with the existing start request.
- The form defaults match the shared policy values; task views render the policy returned by the server.

- [x] Add accessible numeric controls with per-field bounds, increments, unit labels, and restore-default action.
- [x] Preserve drafts across rerenders and submit failures; include parameter values in the pending start/idempotency request.
- [x] Show a clear distinction between adjustable exit settings and fixed platform execution constraints.
- [x] Display immutable run values in active and historical task views and adapt controls to narrow/mobile layouts.

### Task 5: Verify and Review

**Files:**
- Review: all files changed in Tasks 1–4.

- [x] Run `npm run build` and confirm it exits successfully.
- [x] Inspect the final diff for accidental changes to fees, slippage, account balances, or old task records.
- [x] Confirm `git status` contains only the intended source/documentation files and report build evidence and any limitations.

## Coverage Check

- Parameter defaults, limits, step increments, and API rejection: Tasks 1–2.
- Persistence and idempotency: Task 2.
- Runtime use and immutable historical replay: Task 3.
- Existing tasks, startup restoration, and migration compatibility: Tasks 2–3.
- UI usability, draft retention, and mobile layout: Task 4.
- Build and fixed-boundary review: Task 5.
