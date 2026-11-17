# Real Deposits Implementation Plan

> 2026-11-16 最新范围：用户要求删除充值中的 Solana，当前仅支持 Ethereum、BSC 的 USDT / USDC。以下早期三链设计保留为历史参考；实施以两链代码和《收款配置排查》为准。


> Execute inline with test-driven-development and one independent final security/code review, per explicit user instruction to implement without wallet signatures.

**Goal:** Project-owned receiving addresses, assigned per user/network, verified USDT/USDC deposits and database balances with QR/mobile UI.
**Spec:** docs/superpowers/specs/2026-11-02-real-funding-design.md (amended by latest user direction below).
**Architecture:** Independent SQLite funding store and BigInt amounts, read-only network adapters, persisted scan cursors/pending receipts, existing authenticated API and account drawer. No signing keys or chain writes.
**Tech:** TypeScript, existing node:sqlite transactions, qrcode for local QR matrix.

## User-directed amendments / rulings

- User rejects wallet binding/signatures: remove that requirement. Project supplies addresses, uniquely assigned to users on each network; same address cannot be reused for another user. Unassigned/insufficient address inventory stays unavailable, never infer ownership from a shared address.
- Latest scope says deposit, record and show actual amount first: withdrawals remain unavailable. No payout or automatic connection to simulated strategy balances.
- Existing application has SQLite and no PostgreSQL deployment. Deliver independent funding.sqlite with integer strings+BigInt and atomic credits for this phase; do not reuse paper funds or pretend PostgreSQL is configured.
- Asset contracts, decimals, RPC URLs, confirmation depth and user-bound receive addresses are supplied in a server-side configuration file, not fabricated. Default empty config is unavailable. Asset metadata verified through configured read-only nodes before exposing QR.
- EVM confirmations plus receipt/block/log checks; Solana finalized transaction with matching mint and actual recipient owner balances. Scan only after assignment baseline; bounded cursor progress, restart-safe and replay-safe.

## Review focus

Wrong-user shared address allocation; wrong token/chain/decimals; failed or unconfirmed receipts; replay/concurrency; unsafe money conversion; cursor loss; late auth/QR results leaking other user's address; no configured addresses; existing auth/20locale/mobile regressions.

## Tasks

- [ ] RED→GREEN shared funding contracts, amounts/configuration and authoritative EVM/Solana receipt parsers using fixtures.
- [ ] RED→GREEN independent store, immutable user address mapping, cursor/jobs, transactional ledger/balance and unique deposit events; service monitoring and protected API/bootstrap.
- [ ] RED→GREEN local QR + responsive real-funds overview/deposit/records drawer, preserve paper entry and unavailable withdrawals; update20 catalog languages.
- [ ] Complete tests/build/browser/auth/race review and documentation/config example. One independent whole-branch security review; fix material findings; English commits and authorized push.
