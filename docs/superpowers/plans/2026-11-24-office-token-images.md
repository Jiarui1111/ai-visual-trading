# Office Token Images Implementation Plan

> **For agentic workers:** Execute this plan task by task in the current session. Keep changes limited to the approved design and use checkbox (`- [ ]`) steps to track progress.

**Goal:** Display validated GMGN token logos beside positions and buy/sell records on `/office`, with a letter-avatar fallback and compatibility for existing records.

**Architecture:** Read the documented `logo` field from GMGN rank rows and normalize it through one shared HTTPS/host validator. Carry the optional `imageUrl` through buy plans, fills, positions and sales so office history can render the same logo after later scans. Keep the existing data format valid when the field is absent, and permit only GMGN image origins in the document CSP.

**Tech Stack:** TypeScript, Node.js, native HTML/CSS, existing Node `fetch` and `node:sqlite` stores.

**Spec:** `docs/superpowers/specs/2026-11-24-office-token-images-design.md`

## Global Constraints

- Images are display metadata only; token identity remains chain plus contract address.
- Only HTTPS image URLs on `gmgn.ai` or its subdomains are accepted; never allow arbitrary HTTPS hosts.
- Image fields are optional so existing database records remain readable without migration.
- Missing or failed images use the token symbol letter-avatar and never block trading UI.
- Do not change fees, balances, fills, position accounting, or exit decisions.

## Review Focus

- Malformed, non-HTTPS, credential-bearing, or non-GMGN URLs must be omitted by normalization and shared validation.
- Existing snapshots without `imageUrl` must still pass current account, event replay, and ledger checks.
- A GMGN logo load failure must switch to the letter-avatar without a broken-image icon or uncaught exception.
- Sell records must retain the image from the position being closed, even when later scan data differs.
- Image requests must remain covered by CSP and must not broaden `img-src` to arbitrary hosts.

---

### Task 1: Normalize and validate GMGN token images

**Files:**
- Create: `src/shared/tokenImage.ts`
- Modify: `src/shared/observation.ts`
- Modify: `src/server/sources/gmgn/trending.ts`
- Modify: `src/server/sources/normalization.ts`
- Modify: `src/shared/observationValidation.ts`

**Interfaces:**
- Produce `safeGmgnImageUrl(value: unknown): string | undefined` in `src/shared/tokenImage.ts`.
- Add optional `ObservedToken.imageUrl?: string`.
- Read the documented GMGN rank-row `logo` field and store only the sanitized result; retain the raw source snapshot as currently done.

- [ ] Confirm the deployed rank response's `logo` uses `gmgn.ai` or a subdomain; record the observed origin without logging API credentials or full user data.
- [ ] Implement the sanitizer to require HTTPS, an exact `gmgn.ai` apex/subdomain hostname boundary, no URL credentials, and a bounded URL length.
- [ ] Add `imageUrl` to token normalization and validate it when present; invalid values must not invalidate otherwise usable token market data.
- [ ] Run `npm run typecheck` and `npm run build`.

### Task 2: Preserve image metadata in transaction history

**Files:**
- Modify: `src/shared/paperTrading.ts`
- Modify: `src/shared/paperTradingValidation.ts`
- Modify: `src/shared/paperExitValidation.ts`
- Modify: `src/server/trading/amounts.ts`
- Modify: `src/server/storage/paperAccountStore.ts`
- Modify: `src/server/storage/paperExitStore.ts`
- Modify: `src/server/funded/tradingStore.ts`

**Interfaces:**
- Add optional `imageUrl?: string` to `PaperBuyPlan`, `PaperFill`, `PaperPosition`, and `PaperSale`.
- Every store copies the sanitized candidate image URL from the buy plan to its fill and position; sell data copies the URL from the position.

- [ ] Extend plan construction and both account stores to persist the optional URL through buy, position, and sell records.
- [ ] Extend validators to accept a valid optional GMGN URL and continue accepting legacy records with no `imageUrl`.
- [ ] Confirm the URL is never used in ledger identity, deduplication, trade calculations, or position matching.
- [ ] Run `npm run typecheck` and `npm run build`.

### Task 3: Render token images safely in the office

**Files:**
- Modify: `src/client/workspace/portfolio.ts`
- Modify: `src/client/observation/paper.ts`
- Modify: `src/client/workspace/main.ts`
- Modify: `src/client/workspace/styles.css`
- Modify: `src/server/index.ts`

**Interfaces:**
- Keep `paperOrdersMarkup(account, historical)` compatible; add an optional `showTokenImages` boolean defaulting to `false`, and enable it for the office executions panel.
- Render image plus a symbol-based fallback in the position and execution markup; a capture-phase image `error` handler hides failed images and reveals the fallback.

- [ ] Add accessible, fixed-size, lazy-loaded coin images to position cards and office buy/sell rows; escape the URL and symbol in markup.
- [ ] Add an image error fallback that works with the existing CSP, which disallows inline event handlers.
- [ ] Style consistent circular icons and verify the layout remains usable at desktop and narrow mobile widths.
- [ ] Add only `https://gmgn.ai` and `https://*.gmgn.ai` to the CSP `img-src` directive; leave scripts, connections, and other policies unchanged.
- [ ] Run `npm run typecheck` and `npm run build`; inspect the changed render paths and CSP directive for the three logo states: valid, absent, and failed.

### Task 4: Final compatibility review

**Files:**
- Review: all files changed in Tasks 1–3.

- [ ] Check `git diff --check` and review the complete diff for unrelated accounting changes.
- [ ] Confirm legacy records with no image metadata still render the fallback and remain usable.
- [ ] Confirm the final CSP permits only the specified GMGN image hosts and image URLs remain absent from any financial calculation.
