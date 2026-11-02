# User Strategy Workspace Implementation Plan

> **For agentic workers:** Use executing-plans inline with TDD and one independent whole-branch security/code review.

**Goal:** Ship the approved authenticated workspace with explicit user-funded paper tasks and private offices.

**Architecture:** A SQLite registry owns user tasks, idempotency keys and lifecycle state. Each server-generated task UUID owns a separate observation/paper database, reusing tested market, decision and trading services. Shared upstream clients retain rate limiting; no global strategy starts at boot. A public landing and protected workspace/office/history share the existing identity drawer.

**Tech Stack:** TypeScript, Node.js 24.5+, SQLite, existing vanilla client/build system.

**Spec:** `docs/superpowers/specs/2026-11-02-user-strategy-workspace-design.md`

## Global Constraints

- Paper funds only; keep real funding disabled and leave legacy office.sqlite untouched.
- Register first, authenticate before service; derive ownership from session.
- At most one unfinished task per user; start only after explicit POST; restore previously authorized tasks on restart.
- Existing fee/slippage and risk rules remain; stopping rejects new entries and keeps exits alive.
- Test with isolated databases/services only; never restart the user's port8000 process.

## Review Focus

- Guessing another task/run ID or using legacy public API must not expose private data.
- Retry keys must survive restarts; different tabs must not duplicate capital or workers.
- Stop while a scan awaits AI/quotes must disable entries immediately; stale quotes must never force a fabricated exit.
- Shutdown/restart must preserve stopping state and restore risk before scans.
- Login/logout and failed/expired sessions must discard stale client responses and private DOM; mobile forms must remain usable.

## Task 1 — Paper runtime primitives

Files: `storage/{observationStore,paperAccountStore,paperExitStore}.ts`, `trading/{riskMonitor,exits}.ts`, shared paper types/validation, regression tests.

- [ ] Write tests first for custom capital persisted once, manual stop exits with normal costs/quote checks, entry gate while stopping.
- [ ] Observe RED, implement constructor capital argument and explicit manual_stop reason, monitor entry-disable/exit request.
- [ ] GREEN focused existing paper tests and typecheck.

## Task 2 — Private task service

Files: new `shared/strategy.ts`, `server/strategy/{store,runtime,service}.ts`, tests.

- [ ] RED tests: exact decimal bounds, ownership, idempotency/conflict, one active task, persisted recovery, independent capitals, stopped/open-position behavior.
- [ ] Implement registry state starting/running/blocked/stopping/stopped/failed with per-owner lookups; task budgets $1–$1,000,000, two decimals, micros internally. Start requests limited to10/user/hour,10 global unfinished tasks.
- [ ] Implement injected runtime factory; reuse one shared upstream source/client set; store each task at `strategies/<server UUID>/office.sqlite`.
- [ ] Risk starts before scanner; stop disables entry then aborts scanner and requests validated liquidation. No closed task until no position and scan settled. Stop/restart pending tasks remain owned.
- [ ] Record background equity samples only when quote fresh or flat; cap history response to240 samples. GREEN focused tests.

## Task 3 — Authenticated HTTP/bootstrap

Files: new `server/api/strategy.ts`, common account HTTP helpers, server index/bootstrap, HTTP tests.

- [ ] RED: guest401, owner-scoped404, CSRF403, malformed input, oversized JSON, multiple start/retry, stop request.
- [ ] Serve `/workspace`, `/office`, `/history` shell; protect `/api/strategy/*` and `/api/observation*`; retire public scenario access in account-enabled runtime.
- [ ] Start service recovery at boot, never a fresh global runner. Close service workers before identity/registry stores.
- [ ] GREEN HTTP tests and existing account/recovery tests.

## Task 4 — Landing/workspace/mobile and identity integration

Files: new `client/{landing,workspace}/`, app entry, shared navigation styles, account main, office controller; HTML and build.

- [ ] RED render/validation tests for guest vs ready/running/history, safe text, amount form, net valuation and empty state.
- [ ] Build a designed dark landing with static office preview and clear CTAs; authenticated workspace amount card, policies, task actions/history, office using existing real-state scene.
- [ ] Unify identity events: register/login enters workspace, Google callback preserved, logout clears private UI; stale fetches cannot restore private data.
- [ ] Desktop navigation and mobile bottom navigation; 320/390px no horizontal overflow; stop confirmation explains liquidation.
- [ ] GREEN full check plus isolated Chrome two-user/start/stop/guest/Google/email/mobile smoke.

## Task 5 — Review and ship

- [ ] Fresh independent whole-change security review; one TDD fix pass for material findings.
- [ ] `npm run check`, production audit, `git diff --check`, credential exclusion check; document actual results and limits.
- [ ] English commits, fast-forward main and push; provide restart/testing instructions.
