# Account Funding Drawer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans inline with one independent final review.

**Goal:** Implement the approved right-side account drawer with persistent email login, authenticated zero-balance assets and deposit/withdrawal/records views, responsive on mobile. Network/asset/wallet remain explicitly unconfigured; no real receiving address or payment is exposed.
**Architecture:** Separate SQLite identity store (users, hashed login challenges and sessions), fixed Resend email delivery or explicit loopback-only local delivery, same-origin authenticated API; code-native dialog drawer. Real funding adapters/PostgreSQL ledger remain a separate phase once chain/asset/wallet choices are made. Existing paper engine and user DB untouched.
**Tech Stack:** TypeScript, Node >=24.5, node:sqlite/crypto, native dialog/CSS, esbuild. No new dependencies.
**Spec:** docs/用户充值提现系统-产品设计.md plus user's approved steering: own email login, top-right account trigger, right drawer with deposit/withdraw; GMGN used as interaction reference only, not GMGN single sign-on or wallet integration.

## Global Constraints

- Frontend/backend/scripts TypeScript; organized identity, account API, shared contracts and client/account modules; no demo names.
- Local identity storage is not a real funds ledger; no funding credits, fake deposit addresses, real network claims or paper-to-cash transfer.
- Codes crypto-random six digits, TTL5min, single use, five guesses, resend60s, email/hour and requester rate bounds; only HMAC code digests persisted. Local code delivery is explicit and accepted only for loopback APP_ORIGIN; never returned in HTTP. Resend mode sends through fixed HTTPS endpoint and logs no credentials/codes.
- Sessions random256bit, hashed at rest, HttpOnly, SameSite=Strict, 7day expiry, Secure on HTTPS, revoked on logout. POST Origin/Host and content-type/body-size validation.
- Server derives user identity exclusively from session. Unconfigured funding never permits withdrawals, address allocation or funds mutation.
- Desktop drawer440px, mobile full-width, 100dvh safe areas, native focus trap/Escape/return-focus, 44px touch targets and reduced-motion support.

## Review Focus

1. Incorrect code attempts must persist instead of rolling back; resend invalidates old challenges; racing verifications create one session.
2. Cross-origin/oversize/malformed requests cannot consume arbitrary resources or expose secrets.
3. Unknown/revoked sessions cannot access another user's account or records.
4. Local email mode cannot be enabled for a public origin; delivery failure never authenticates.
5. Real asset zero state cannot show fictional paper capital, a usable address, fake QR or an enabled withdrawal.

## Task 1: Identity storage and secure delivery

Files: shared/account.ts; identity/store.ts, application.ts, delivery.ts, config.ts; tests/accountIdentity.test.ts.
Interfaces: IdentityStore.requestChallenge(email,requester,now) returns private delivery challenge; verify(challengeId,email,code,now) returns session+user or safe error; authenticate(cookieToken,now), logout; AccountApplication provides session/funding status, delivery and close.
- [x] RED then GREEN OTP expiry, attempts, resend/rates, single use, restart, hashed storage, session/logout and user isolation.
- [x] Resend timeout/body checks and safe failures; local sender restricted to loopback. Full check and commit.

## Task 2: HTTP integration

Files: api/account.ts, server/index.ts, scripts/build.ts as needed, .env.example; tests/accountApi.test.ts.
Interfaces: createApplicationServer(publicDirectory,observation?,account?) keeps existing signatures compatible; GET /api/account/session, POST /api/account/code, /login, /logout, authenticated GET /api/funding, /records, /deposit, blocked POST /api/funding/withdrawals.
- [x] RED then GREEN content limits, Origin/Host, cookies, unauthorized/ownership, unavailable funds, safe response fields, no secrets.
- [x] Separate accounts.sqlite and persisted secret outside ignored environment; shutdown closes both stores; full check.

## Task 3: Responsive account drawer

Files: client/account/{main,view,api}.ts, account/styles.css, shared validators; index.html, client/main.ts, scripts/build.ts and server static whitelist; tests/accountView.test.ts.
- [x] RED then GREEN escaped markup, explicit local/real email delivery label, mode/zero/unavailable states, no real address or enabled withdrawal.
- [x] Desktop/mobile drawer, login/code/resend/loading/errors, tabs overview/deposit/withdraw/records/profile, actual session restoration/logout. Focus management and no background scroll. Office/replay unaffected.
- [x] Full check/build and isolated browser integration including real local API, OTP login, refresh/logout, desktop/mobile/keyboard. Never stop user service or modify paper data.

## Task 4: Review and delivery

- [x] One whole-branch review including security checklist/audit; RED→GREEN repair pass.
- [x] Update product design with drawer/navigation and first-phase boundaries, run guide and verification record.
- [x] English commits and authorized push. Real chain/wallet/ledger/TOTP remain explicitly pending rather than pretending completed money services.


## Execution record

Implemented inline under existing authorization, with one whole-branch independent review and one repair pass. Identity/API/UI changes are committed as one coherent vertical because the new header, module initialization and API contracts are consumed together. RED→GREEN evidence recorded for each task. Independent Important stale-session response and Minor focus/expiry issues fixed; no deferred findings. Additional delivery failure and cross-connection/restart tests pass. Final `npm run check`: 123 tests, typecheck and build successful; browser live-local-API login/session/logout, desktop/mobile320/390 and old office/replay verified. Security/audit and exact deferred real-money scope: [verification record](../../verification/2026-10-29-account-funding-drawer.md).
