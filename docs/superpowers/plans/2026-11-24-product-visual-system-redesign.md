# Product Visual System Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign every product surface with a cohesive professional trading terminal visual system for desktop and mobile while preserving all existing workflows and business behavior.

**Architecture:** Establish shared CSS design tokens and typography in the global stylesheet, then refit page-specific styles and markup to those tokens in small page groups. Keep existing client rendering, APIs, image sources, and product state; only adjust presentation, local image fallbacks, and responsive/accessibility styling.

**Tech Stack:** TypeScript client rendering, HTML, CSS, existing esbuild build pipeline; no new runtime dependencies or raster backgrounds.

**Spec:** `docs/superpowers/specs/2026-11-24-product-visual-system-design.md`

## Global Constraints

- Use a deep graphite canvas, restrained layered panels, subtle borders, and less decorative glow/grid/scanline treatment.
- Use violet for brand and selected states, green/red for positive/negative financial movement, and amber for warnings/risk/pending states.
- Use a reliable system-first font stack; do not depend on Google Fonts for usable text rendering.
- Preserve all authentication, trading, funding, withdrawal, settlement, and API behavior.
- Preserve all supported locales, including simplified/traditional Chinese and Arabic RTL.
- Use existing token image sources with a deterministic accessible fallback; do not add an image or icon dependency.
- Maintain reduced-motion support, visible keyboard focus, and touch-sized controls.
- Do not add or run tests for this visual task. Verify using typecheck/build, diff checks, and a manual responsive review.
- Use English commit messages and push work to `dev`; do not modify `main`.

## Review Focus

- External Google font requests fail: the entire app must retain intended hierarchy and legibility using local system fonts. Verify by disabling external requests in browser tools or removing network access.
- Long translated labels, large text scaling, and Arabic RTL: navigation, forms, metric cards, and drawers must not clip or reorder controls incorrectly. Inspect representative locales and RTL.
- Narrow mobile viewport: portfolio, transaction rows, funding forms, auth drawer, and bottom navigation must not cause horizontal overflow or cover actions. Inspect 320px, 390px, and tablet widths.
- Missing or blocked token logo: render a stable monogram fallback with useful accessible text and no broken-image indicator.
- Reduced-motion preference: office status remains understandable without animation and decorative motion is suppressed.

## File Map

- `src/client/styles.css`: global palette, typography, app background, shell, navigation, common controls, focus, and motion tokens.
- Root `index.html`: shared stylesheet order and document metadata only if required for the visual foundation.
- `src/client/workspace/styles.css`: landing, strategy workspace, history, office, portfolio, and responsive layouts.
- `src/client/workspace/view.ts`, `portfolio.ts`, `main.ts`: visual markup and existing token-image fallback presentation; preserve data and event behavior.
- `src/client/landing/view.ts`: landing preview hierarchy and accessible decorative imagery.
- `src/client/account/styles.css`, `view.ts`, `authView.ts`, `icons.ts`: drawer, auth forms, balance cards, deposits, and account controls.
- `src/client/withdrawals/view.ts` and `src/client/withdrawalAdmin/styles.css`, `index.html`: withdrawal form and admin queue presentation.
- `src/client/i18n/styles.css`: locale-specific text direction, wrapping, and long-label safeguards.
- `src/client/render/roles.ts`, `charts.ts`, `dashboard.ts`: only if inspection during implementation shows the visual office or chart needs contained presentation changes; do not alter event/data semantics.

## Tasks

### Task 1: Shared visual foundation and typography

**Files:** Modify `src/client/styles.css`, `src/client/workspace/styles.css`, `src/client/account/styles.css`, `src/client/i18n/styles.css`, and root `index.html` only if stylesheet or document metadata needs updating.

- [ ] Define CSS variables for graphite backgrounds, surface levels, borders, text levels, brand violet, positive, negative, warning, radii, spacing, and shadows in one global location.
- [ ] Replace the remote Google Fonts import with a system-first sans-serif stack and a separate restrained monospace stack for financial/technical values; use tabular numerals where appropriate.
- [ ] Refactor duplicate body/page typography and shared common controls to consume the tokens without changing selectors that are relied on by behavior.
- [ ] Reduce global radial gradients, high-contrast grid texture, and decorative glow. Keep one low-noise background treatment that does not reduce contrast.
- [ ] Add shared visible focus, disabled, hover, reduced-motion, and minimum touch-target rules.
- [ ] Run `npm run typecheck`, `npm run build`, and `git diff --check`; manually inspect public landing and authenticated shell in a desktop browser.
- [ ] Commit as `style: establish cohesive trading terminal design tokens`.

### Task 2: Landing page, navigation, and account entry

**Files:** Modify `src/client/landing/view.ts`, `src/client/workspace/styles.css`, `src/client/account/authView.ts`, `src/client/account/view.ts`, `src/client/account/icons.ts`, and `src/client/account/styles.css`.

- [ ] Simplify the landing hero hierarchy: product purpose and primary register/login action first; compact office preview as supporting visual; remove redundant decorative labels and orbit effects while retaining localized text.
- [ ] Give agent preview marks a consistent icon language; ensure decorative symbols are hidden from assistive technology and text carries the information.
- [ ] Normalize guest header, signed-in navigation, register/login entry, account drawer header, and auth form controls to shared sizes and colors.
- [ ] Keep Google and email authentication actions distinct and preserve existing event attributes and form names.
- [ ] Tune drawer behavior for mobile full-height presentation, safe areas, clear back/close controls, and scrollable content.
- [ ] Run typecheck/build/diff check and manually inspect landing/auth drawer at desktop and 320px/390px widths, including keyboard focus.
- [ ] Commit as `style: refine landing and account entry flows`.

### Task 3: Strategy workspace and history

**Files:** Modify `src/client/workspace/view.ts`, `src/client/workspace/main.ts` only for presentation state if necessary, and `src/client/workspace/styles.css`.

- [ ] Reorder strategy setup visually so funding source and available balance, amount, start/stop controls, and eligibility reason form one clear primary flow.
- [ ] Make status, disabled state, warning, and running state distinguishable through labels/icons plus color.
- [ ] Establish consistent headings, compact metric cards, number formatting alignment, and history row hierarchy.
- [ ] Adapt setup and history to tablet/mobile single-column layouts with full-width primary actions and no clipped translated labels.
- [ ] Preserve all existing `data-*` attributes, element IDs, button states, user balances, and handlers.
- [ ] Run typecheck/build/diff check and manually inspect guest, funded, running, and history layouts at desktop, tablet, and mobile widths.
- [ ] Commit as `style: clarify strategy workspace and history hierarchy`.

### Task 4: Trading office, portfolio, charts, and token imagery

**Files:** Modify `src/client/workspace/portfolio.ts`, `src/client/workspace/view.ts`, `src/client/workspace/main.ts`, `src/client/workspace/styles.css`, and `src/client/render/charts.ts` or `roles.ts` only when needed for contained presentation.

- [ ] Make current positions the primary office data panel; prioritize asset identity, position value, net P&L and percentage, entry/market price, quote freshness, and per-position intervention.
- [ ] Render recent executions as a compact chronological feed with clear side, time, amount, fees, and net outcome; stack rows on mobile instead of forcing a wide table.
- [ ] Reduce office scene contrast, glow, scanlines, and unnecessary grid decoration; keep role names/status visible and animations tied only to actual state.
- [ ] Ensure no placeholder animation or decoration implies work that did not happen; idle/waiting/rejected states remain visible and calm.
- [ ] Add or refine local monogram fallback for missing/failed remote token images, with consistent dimensions, contrast, and accessible label; retain the current image source and error handling.
- [ ] Make candidate evidence and decision details compactly expandable and keep chart values interpretable by labels/text, not color alone.
- [ ] Run typecheck/build/diff check and manually inspect office/portfolio at 1440px, tablet, 390px, and 320px; verify a blocked logo request still produces a clean fallback.
- [ ] Commit as `style: prioritize portfolio and calm the trading office`.

### Task 5: Funding, withdrawals, admin, localization, and final polish

**Files:** Modify `src/client/account/styles.css`, `src/client/account/view.ts`, `src/client/withdrawals/view.ts`, `src/client/withdrawalAdmin/styles.css`, `src/client/withdrawalAdmin/index.html`, and `src/client/i18n/styles.css`.

- [ ] Apply consistent asset selectors, available/frozen balance cards, deposit address/QR presentation, withdrawal quote/confirmation, record status, and destructive action treatment.
- [ ] Make the withdrawal administration queue and forms use the same typography, statuses, buttons, and responsive card layouts while preserving operational controls.
- [ ] Verify long labels, number/date formatting, and direction-aware spacing in English, simplified Chinese, traditional Chinese, and Arabic RTL; add layout rules rather than changing translated product copy unless a current label is demonstrably broken.
- [ ] Ensure bottom navigation respects safe areas and never covers the last form action or content.
- [ ] Run `npm run typecheck`, `npm run build`, and `git diff --check`; manually walk the full landing → account → workspace → office → funding/withdrawal journey at desktop and mobile breakpoints with reduced motion enabled.
- [ ] Review each acceptance criterion in the spec and fix any visual regression without changing business behavior.
- [ ] Commit as `style: unify funding and withdrawal surfaces`.

### Task 6: Independent final review and delivery

**Files:** Review the complete diff; no planned product files beyond Tasks 1–5.

- [ ] Compare the final implementation against every acceptance criterion in `docs/superpowers/specs/2026-11-24-product-visual-system-design.md`.
- [ ] Review for changed event identifiers, hidden or inaccessible actions, data claims unsupported by live state, locale clipping, external font dependencies, and mobile overflow.
- [ ] Run `npm run typecheck`, `npm run build`, and `git diff --check` after fixes.
- [ ] Commit any final corrections in English and push the completed `dev` branch; report commits and any limitations. Do not deploy or alter `main`.

## Plan Self-Review

- Spec sections map to Tasks 1–5: visual system/typography (1), landing/auth (2), workspace/history (3), office/portfolio/images/charts (4), account/funding/withdrawal/admin/localization/responsive/accessibility (5). Task 6 verifies the criteria and delivery boundary.
- Scope remains presentation-only; existing APIs, funds, positions, controls, and trading logic are explicitly protected.
- The file map follows current client module ownership and the build's copied CSS assets. Conditional files (`charts.ts`, `roles.ts`, root `index.html`) are only changed if the targeted visual need is confirmed while executing.
- Verification uses typecheck/build/manual responsive review and does not add or run tests, per project instruction.
