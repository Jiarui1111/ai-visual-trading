# Google Authentication Implementation Plan

> **For agentic workers:** Use executing-plans to implement this plan inline, with one independent whole-change review at completion.

**Goal:** Enable the existing Google login and registration buttons with verified server-side OAuth.

**Architecture:** Add focused Google provider and pending-flow modules beside the existing identity store. Reuse existing session cookies and account drawer; preserve email authentication.

**Tech Stack:** TypeScript, Node.js 24.5+, SQLite, jose.

**Spec:** `docs/superpowers/specs/2026-11-02-google-authentication-design.md`

## Global Constraints

- Secrets only in ignored local configuration; no real tokens in fixtures or logs.
- Separate login/register; stable Google subject; no automatic email linking.
- 10-minute single-use flows, per-requester 30 starts/hour, 7-day sessions.
- Isolated tests only; do not restart the user's service or modify user account data.

## Review Focus

- Cross-site callback must receive its Lax binding cookie without weakening the session cookie.
- Same email with a different subject must not acquire an existing identity.
- Multiple tabs, expired state, cancellation and network failures must recover with fresh authorization.
- Legacy email sessions and registration must survive schema extension.
- Redirects, provider errors and malformed responses must not expose secrets or select external return URLs.

## Task 1: Provider and configuration

Files: `identity/config.ts`, new `identity/googleProvider.ts`, `tests/googleProvider.test.ts`.

- [x] Write failing tests for configuration pairs, authorization URL, fixed token exchange and signed JWT claims.
- [x] Run focused tests and observe failures.
- [x] Implement `GoogleProvider.authorizationUrl(state,nonce,verifier)` and `exchange(code,nonce,verifier)`; inject fetch for tests, use fixed Google endpoints and bounded request time/body.
- [x] Run provider tests and typecheck.

## Task 2: Flow, identity and HTTP

Files: new `identity/googleFlow.ts`, `identity/store.ts`, `identity/application.ts`, `api/account.ts`, `tests/googleIdentity.test.ts`, `tests/googleApi.test.ts`.

- [x] Write failing tests for state/browser/expiry/replay/rate limits, purpose separation, subject mapping and email collision, callback redirects and cookies.
- [x] Observe failures, then implement encrypted pending flows and `store.googleIdentity(subject,email,purpose,now)` returning existing session shape with method metadata.
- [x] Add POST `/api/account/google/start` and GET `/api/account/google/callback`; preserve Origin/Host checks and sanitize callback outcome.
- [x] Run focused and existing account tests.

## Task 3: Client, configuration and documentation

Files: `shared/account*.ts`, `client/account/{api,main,view}.ts`, new client callback helper and tests, `.env.example`, README.

- [x] Write failing tests for authorization URL validation, static callback result parsing and Google session presentation.
- [x] Connect buttons to same-origin POST then browser redirect; handle callback once, clean URL and refresh drawer.
- [x] Write authorized credentials to ignored `.env` without printing or changing other settings.
- [x] Run `npm run check`, `npm audit --omit=dev`, and isolated HTTP/browser checks.
- [x] Perform independent code/security review, fix material findings with regression tests, commit in English and push.
