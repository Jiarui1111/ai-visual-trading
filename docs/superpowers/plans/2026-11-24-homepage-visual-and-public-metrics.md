# Homepage Visual and Public Metrics Implementation Plan

> **For agentic workers:** Use the native execution workflow to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refresh the public homepage with a refined interactive financial-network background, prominent typography, genuine platform metrics, and useful guest interactions.

**Architecture:** Add a read-only server aggregation over the existing funding and funded-trading SQLite records, expose only aggregate values through a public GET endpoint, and render them in the landing page. Keep the visual effect in a focused landing module that owns its Canvas animation and pointer lifecycle; preserve the existing auth and navigation event contracts.

**Tech Stack:** TypeScript, existing Node HTTP server and SQLite database, existing browser APIs, CSS Canvas rendering, current i18n system and esbuild pipeline. No new runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-11-24-homepage-visual-and-public-metrics-design.md`

## Global Constraints

- The animation is decorative, local, responsive, and disabled for `prefers-reduced-motion`.
- `GET /api/public/metrics` returns aggregate values only; it does not expose account identifiers, addresses, or transaction rows.
- Total trade volume is the sum of notional from completed internal `buy` and `sell` events in `funded_events`.
- Total deposited funds include confirmed rows in `funding_deposits` only, using each asset's configured decimals and a 1:1 USD-equivalent rate for USDT and USDC.
- Admin credits, strategy P&L, unconfirmed deposits, plans, quotes, and rejected candidates are excluded from deposited funds or trade volume as specified in the design.
- No fabricated metrics, unauthenticated account actions, or changes to auth, funding, withdrawal, trading, or settlement behavior.
- Keep all existing `data-*` event contracts and locale formatting behavior.
- Do not add or run tests for this task. Use typecheck, production build, and diff checks; browser preview is a separate user-visible review step.
- Keep commits in English and push only to `dev`; do not modify `main`.

## Review Focus

- A newly initialized database with missing or empty metric tables must produce a valid zero state without leaking an error or blocking the landing page.
- Malformed ledger JSON or an unsafe amount must fail the metric response clearly rather than silently producing an inaccurate total.
- A slow or unavailable public metrics endpoint must not block the hero, guest actions, or account entry.
- Route changes, language changes, back/forward navigation, and pagehide must dispose Canvas animation and pointer listeners without duplicate loops.
- Mouse interaction must be limited and smooth; touch and reduced-motion users must get a static or low-motion presentation with all content accessible.
- Long translations, Arabic RTL, and narrow widths must keep title, metrics, and buttons readable without horizontal overflow.

## File Map

- `src/server/publicMetrics/service.ts`: exact BigInt aggregation from the funding and funded-trading database tables; return a small aggregate response shape.
- `src/server/api/publicMetrics.ts`: unauthenticated GET-only HTTP handler with bounded public caching and explicit unavailable/error responses.
- `src/server/index.ts`: route the metrics handler before authenticated handlers and provide access to the existing funding database.
- `src/client/landing/view.ts`: add hero background canvas, metric placeholders, labels, and accessible structure while keeping existing CTA data attributes.
- `src/client/landing/effects.ts`: fetch and render aggregate metrics; mount/dispose landing-only effects.
- `src/client/landing/background.ts`: draw and animate the wireframe sphere/curves/particles, smooth pointer response, size changes, and cleanup.
- `src/client/workspace/main.ts`: mount landing effects on `/`, dispose on route changes/pagehide, and keep existing navigation/auth event behavior.
- `src/client/workspace/styles.css`: homepage typography, background/canvas layering, metrics, button hierarchy, and desktop/tablet/mobile layouts.
- `src/client/i18n/source.ts` and `src/client/i18n/locales/*.ts`: localized metric labels, units, loading/unavailable states, and concise explanatory text, using the existing fallback conventions.
- `src/client/main.ts`: add landing modules only if the current import graph requires an explicit entry import.

## Tasks

### Task 1: Add exact public metric aggregation

**Files:** Create `src/server/publicMetrics/service.ts`; use database types and public response types from the existing shared/server modules.

**Interface:**
- `readPublicMetrics(db: DatabaseSync, now?: number): PublicMetrics`
- `PublicMetrics = { tradingVolumeMicros: string; depositedMicros: string; generatedAt: string }`

- [ ] Read confirmed deposits by joining `funding_deposits` with `funding_assets`; convert each integer unit amount to USD micros using `decimals` and the approved 1:1 stablecoin assumption.
- [ ] Read `funded_events` where `kind` is `buy` or `sell`; parse and validate `payload.notionalMicros` as a non-negative safe integer before adding with `BigInt`.
- [ ] Treat missing tables as empty only when the database has not initialized those modules; treat malformed rows or unexpected values as a metric integrity error.
- [ ] Return canonical integer strings and an ISO timestamp; do not return individual rows or owner fields.
- [ ] Run `npm run typecheck`, `npm run build`, and `git diff --check`; commit as `feat: aggregate public platform metrics`.

### Task 2: Expose a cached public read-only endpoint

**Files:** Create `src/server/api/publicMetrics.ts`; modify `src/server/index.ts`.

**Interface:** `handlePublicMetricsRequest(request: Request, db?: DatabaseSync): Response | null`.

- [ ] Match exactly `GET /api/public/metrics`; return 405 with `Allow: GET` for other methods on that path and 404 only for unknown paths under the new route prefix.
- [ ] Delegate aggregation to `readPublicMetrics`; use a short public cache policy (30 seconds with bounded stale-while-revalidate) and JSON response headers.
- [ ] Return a stable `503` response with a non-sensitive error code if database aggregation is unavailable or inconsistent; never include SQL errors, file paths, user data, or credential details.
- [ ] Pass the existing `funds.store.db` into the public endpoint without making account login a prerequisite; leave existing authenticated API routing unchanged.
- [ ] Run `npm run typecheck`, `npm run build`, and `git diff --check`; commit as `feat: expose public homepage metrics`.

### Task 3: Render genuine metrics and localized homepage structure

**Files:** Modify `src/client/landing/view.ts`, create `src/client/landing/effects.ts`, modify `src/client/workspace/main.ts`, and update locale dictionaries.

**Interface:**
- `mountLandingEffects(root: HTMLElement): () => void` mounts the statistics loader and background controller, then returns one cleanup function.

- [ ] Add semantic metric regions for “累计交易额” and “确认存入资金”; render an explicit loading state and an empty value until API data arrives.
- [ ] Fetch `/api/public/metrics` with same-origin credentials and a bounded timeout; validate the response shape, format integer micros with the current locale, and render a localized unavailable state on failure without blocking the rest of the page.
- [ ] Include a short accessible disclosure that trade volume comes from internal ledger fills and deposits include confirmed USDT/USDC only; use USD-equivalent formatting.
- [ ] Add translation keys to the source/default English and all currently supported locale dictionaries; preserve interpolation and RTL conventions.
- [ ] Keep existing guest CTA behavior (`data-auth="register"`), signed-in navigation behavior, language picker, and hash links; make any newly added public CTA scroll or open the existing auth flow rather than remaining inert.
- [ ] Mount effects only while rendering `/`; dispose them before replacing the landing DOM and on `pagehide` or locale rerender to prevent duplicate requests/animation loops.
- [ ] Run `npm run typecheck`, `npm run build`, and `git diff --check`; commit as `feat: show public metrics on homepage`.

### Task 4: Build the interactive, responsive hero background

**Files:** Create `src/client/landing/background.ts`; modify `src/client/landing/view.ts` and `src/client/workspace/styles.css`.

**Interface:**
- `mountLandingBackground(root: HTMLElement): () => void` owns all Canvas event listeners, observers, animation frames, and cleanup.

- [ ] Add an aria-hidden Canvas behind the hero content and draw a restrained wireframe sphere, orbital arcs, and sparse particles using existing browser APIs.
- [ ] Use `requestAnimationFrame` with pointer coordinates smoothed toward a clamped target; register pointer movement only for fine pointers and only when reduced motion is not requested.
- [ ] Resize the Canvas for device pixel ratio with a safe upper bound; pause animation when the page is hidden or the hero is offscreen, and resume without creating additional loops.
- [ ] On touch/mobile, use a slower ambient animation without pointer tracking; under reduced motion, draw a static frame and register no continuous animation.
- [ ] Ensure the Canvas uses no remote image/font or external library and remains non-interactive (`pointer-events: none`) so CTAs retain input.
- [ ] Style title, explanatory copy, action buttons, and metric row above the background with intentional contrast; collapse to a single column and scale down the artwork on tablet/mobile.
- [ ] Run `npm run typecheck`, `npm run build`, and `git diff --check`; commit as `style: add interactive homepage hero background`.

### Task 5: Final review and delivery

**Files:** Review complete diff; make only corrections required by the spec.

- [ ] Check the final implementation against each acceptance criterion in the design specification and this plan's review focus.
- [ ] Confirm guest navigation and registration entry still use the existing event path and that no action claims to perform a deposit or trade without authentication.
- [ ] Run `npm run typecheck`, `npm run build`, and `git diff --check`; do not run tests under the current instruction.
- [ ] Commit any corrections in English and push completed changes to `origin dev`; do not deploy or modify `main`.

## Plan Self-Review

- Every design section maps to a task: backend metrics (1–2), visitor-facing metrics and CTA/i18n behavior (3), interactive responsive art and title hierarchy (4), and acceptance criteria/route lifecycle review (5).
- The public metric endpoint reads only aggregate results; it uses the already-shared funding SQLite database and does not add tables or alter ledger behavior.
- Canvas behavior is isolated behind a mount/dispose interface so route and language rerenders can clean it up independently of page rendering.
- The implementation is scoped to the homepage and one public read-only endpoint; account, trading, deposit, withdrawal, and admin flows are unchanged.
- Browser visual review is not automated in this plan. The user should inspect the deployed `dev` preview after implementation; numeric sources can be checked with the public endpoint response.
