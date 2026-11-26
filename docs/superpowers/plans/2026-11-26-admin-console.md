# Admin Console Implementation Plan

> **Historical plan:** The withdrawal steps below were superseded on 2026-11-26. Current behavior is manual off-platform payout: user requests freeze their ledger balance; staff pay externally, then mark paid in `/admin`, or reject to release the frozen balance. Withdrawal email codes, payout whitelist checks, and chain receipt verification are no longer part of the current flow. See `docs/提现运行说明.md`.

> **For agentic workers:** This plan is intended for direct sequential implementation by the current implementer, followed by an independent security and code review. Keep every commit in English. Do not deploy or restart the live server from this workspace.

**Goal:** 在现有 TraceTrade 站点提供独立的管理控制台，让管理员安全查看用户和已入账充值，并审核、处理及追踪提现申请。

**Architecture:** 新增独立管理员凭据与会话模块，账号由服务器受限配置文件显式提供，密码使用 Node `scrypt` 校验；后台会话摘要和登录限速状态存放在 `DATA_DIRECTORY/admin.sqlite`。`/admin` 使用独立客户端入口。所有 `/api/admin/*` 请求先经过独立管理员会话鉴权。用户、充值和提现数据由服务端分页协调身份库与资金库，浏览器不接触数据库。提现操作映射到配置中的既有 `withdrawalActorId`，继续复用 `WithdrawalService`、现有管理员白名单、邮箱二次验证和双管理员异常处置。

**Tech Stack:** TypeScript、Node.js >=24.5、内置 `node:sqlite` 与 `node:crypto`、现有 HTML/CSS/ESBuild 构建流程；不新增运行依赖或另起服务。

**Spec:** `docs/superpowers/specs/2026-11-26-admin-console-design.md`（已由用户确认）。

## Global Constraints

- 不建立默认账号/密码、不提供管理员自助注册；配置缺失时管理后台失败关闭。
- 管理员身份通过 `withdrawalActorId` 映射到身份库中的有效邮箱用户，且必须在 `WITHDRAWAL_CONFIG_FILE` 管理员白名单内；邮箱二次验证继续发送到该邮箱。没有有效映射或二次验证配置时拒绝提现管理，不绕过现有安全条件。
- 登录 Cookie 使用随机令牌，SQLite 仅保存摘要；HTTPS 下为 `Secure`、`HttpOnly`、`SameSite=Strict`，限定 Path `/api/admin`，设置有限过期时间。管理接口校验 Origin；所有写请求要求 CSRF token。
- 管理用户配置文件采用明确版本化 JSON 格式，权限收紧至 `0600`；密码哈希仅用 `scrypt`，比较采用常量时间。哈希创建脚本从 stdin 读取密码，不通过命令行参数、日志或仓库文件传递明文密码。
- 用户、充值、提现均服务端分页，限制页大小和筛选长度，SQL 参数化；不得将完整身份/资金数据库或无界记录列表返回浏览器。
- 充值页面只读取 `funding_deposits` 已确认入账记录，不添加改余额、送余额、人工确认充值入口。
- 提现审批、领取、外部转账哈希登记和异常处理只调用已有 `WithdrawalService` 状态机；应用不持有私钥，不广播交易、不允许手工标记完成、不改变金额、费用、网络、账本或链上验证规则。
- 提现列表涵盖活动和终态历史记录；详情显示已有提现审计、尝试和核验记录。收款地址在列表遮挡，详情才显示。
- 不修改普通用户登录/注册行为，不改 `main`，不连接或迁移运行中的服务器数据库；不部署、不重启服务器。
- 不新增或运行测试，除非用户明确要求。实施验证仅使用 `npm run typecheck`、`npm run build`、`git diff --check` 和静态安全/代码复核；这些命令不访问用户生产数据库或外部链。

## Review Focus

- 新管理员 Cookie 不得被普通用户会话接受，普通用户 Cookie 不得访问任何管理 API；登录失败须统一响应并受速率限制。
- `withdrawalActorId`、后台管理员用户名与现有提款授权邮箱的映射必须稳定、不可由请求体覆盖。
- `/api/admin/withdrawals/*` 必须由新的管理认证处理器先行接管，不能落回旧的普通用户会话路由。
- 登录/列表查询防止 CSRF、跨源请求、SQL 注入、枚举和无限分页；错误和日志不泄漏凭据、验证码、token、全量地址。
- 充值只显示已经写入账本的事实记录；用户归属通过身份 ID 关联，不通过邮箱猜测。
- 提现状态转移、并发领取、重复审核、重复哈希登记、双人异常复核仍由原有 service/store 保证。
- 手机端列表、详情和资金操作的确认信息可读且可操作；没有状态变化时不显示“处理成功”。

## 文件与接口约定

- `src/server/admin/config.ts`: 解析并验证版本化管理员配置文件。账号记录字段固定为 `username`、`passwordHash`、`withdrawalActorId`；用户名唯一，映射 ID 必须可在身份库查到。配置文件位置通过 `ADMIN_USERS_FILE` 指定。
- `src/server/admin/store.ts`: 管理会话摘要、过期时间、登录失败速率窗口和后台安全审计；数据库位于 `DATA_DIRECTORY/admin.sqlite`。
- `src/server/admin/auth.ts`: `login(username,password,requester,now)`、`authenticate(token,now)`、`logout(token)`、`csrfToken(session)`；密码验证使用 `node:crypto` 的 `scrypt`/`timingSafeEqual`，未知账号执行等时的虚拟哈希校验。
- `src/server/api/admin.ts`: 先于 `handleWithdrawalRequest` 处理 `/api/admin/*`；验证独立管理员会话，规范化/限长请求，设置安全 cookie；非提现的查询与动作均在此注册。
- `src/server/admin/queryService.ts`: 用受限 Store 查询分页用户、已入账充值、所有状态提现，并按返回行 ID 批量取得邮箱。不得向 API 层传递裸 `DatabaseSync`。
- `src/server/identity/store.ts`: 增加最小化 `adminListUsers()`、`adminUsersByIds()` 管理查询，返回 ID、邮箱、注册时间，不返回挑战、会话或 provider 凭据。
- `src/server/funding/store.ts`: 增加参数化 `adminListDeposits()`，从 `funding_deposits` 的事件 payload 解析网络、币种、数量、确认时间、哈希及接收地址；加入 owner、时间、网络、币种和哈希过滤。
- `src/server/withdrawals/store.ts` / `service.ts`: 增加有界的全状态管理员分页查询与提现详情审计读取；处理操作仍使用原 service 方法。新增入参由管理认证得到的 `withdrawalActorId` 提供。
- `src/client/admin/`: 独立登录与工作台客户端；页面入口 `index.html`、样式 `styles.css`、TS 模块 `main.ts`、API client/query-state 模块和三类页面模块。所有动态内容作为文本或转义模板渲染。
- `scripts/create-admin-password-hash.ts`: stdin 输入、校验密码强度并输出可粘贴入管理员配置的 scrypt 字符串；不写入配置文件、不打印输入内容。
- `scripts/build.ts`、`src/server/index.ts`、`.env.example` 与 `README.md`: 注册 admin 页面静态文件、独立客户端构建与 `ADMIN_USERS_FILE` 配置文档。

管理员配置 JSON 示例只作为文档格式示意，不包含真实哈希或账号：

```json
{
  "version": 1,
  "admins": [
    {
      "username": "replace-with-admin-name",
      "passwordHash": "scrypt$<salt-hex>$<derived-key-hex>",
      "withdrawalActorId": "<existing-identity-user-id>"
    }
  ]
}
```

### API contract

- `POST /api/admin/auth/login` `{username,password}` → 管理摘要、CSRF token；设置管理 Cookie。失败统一返回 `invalid_credentials` 或限速状态。
- `GET /api/admin/auth/session` → 当前管理会话及 CSRF token；未登录返回 401。
- `POST /api/admin/auth/logout` → 撤销当前会话、清除 Cookie，写请求要求 CSRF。
- `GET /api/admin/users?query=&from=&to=&cursor=&limit=` → `{items:[{id,email,registeredAt}],nextCursor}`。
- `GET /api/admin/deposits?query=&network=&symbol=&from=&to=&cursor=&limit=` → `{items:[{id,userId,email,network,symbol,units,confirmedAt,transactionHash,receiver}],nextCursor}`。
- `GET /api/admin/withdrawals?...` → 全状态列表与分页；`GET /api/admin/withdrawals/:id` → 详情、状态审计、attempts/observations。
- `POST /api/admin/withdrawals/code`、`verify`、`review`、`claim`、`register`、`resolve` → 在管理会话和 CSRF 校验通过后映射到既有提款二次验证/状态机。代码请求使用关联 identity user 邮箱；`verify` 为本次管理 session 建立既有短时 grant。

错误响应不含 SQL、堆栈、数据库路径或收款密钥。列表返回分页元数据，不返回身份/资金数据库路径。

---

### Task 1: 建立管理员凭据格式、密码工具与独立会话存储

**Files:** Create `src/server/admin/config.ts`, `src/server/admin/store.ts`, `src/server/admin/auth.ts`, `scripts/create-admin-password-hash.ts`; modify `src/server/config.ts` only for validated `ADMIN_USERS_FILE` resolution if needed.

- [ ] Define and validate versioned config shape; reject duplicate normalized usernames, malformed scrypt encodings, empty secrets, duplicate withdrawal actor IDs, unknown fields that could alter permissions, and files with insecure permissions. Resolve configured path without assuming developer-machine absolute paths.
- [ ] Add stdin password hashing utility with prompt/TTY handling, minimum length policy, random salt, and a documented output format; never echo the input or accept it from argv.
- [ ] Add admin session persistence with digest-only random token, issued/expiry/revoked times, CSRF secret/digest, and hashed requester key for rate limits. Use transactions, cleanup expired records, file mode `0600`, database directory `0700`.
- [ ] Implement username/password verification using scrypt and constant-time comparisons; use dummy hash work for unknown usernames. Uniformly reject disabled/malformed account mapping.
- [ ] Add login rate limiting by normalized username digest and requester digest, bounded attempts/window/lock duration; persist attempts across process restarts and do not log raw email/IP/password.
- [ ] Implement session create/authenticate/logout and explicit close lifecycle; ensure rotation/revocation invalidates CSRF and old cookie.
- [ ] Static verification: `npm run typecheck` and `git diff --check`.
- [ ] Commit: `feat: add isolated administrator authentication`.

### Task 2: Wire protected admin APIs and preserve withdrawal authorization

**Files:** Create `src/server/api/admin.ts`; modify `src/server/index.ts`, `src/server/identity/store.ts`, `src/server/identity/application.ts`, `src/server/withdrawals/service.ts`, `src/server/withdrawals/config.ts`, and runtime wiring in `src/server/admin/`.

- [ ] Add minimal identity lookup by ID and paged user search helpers; never expose IdentityStore internals or session/challenge fields.
- [ ] Load admin config at server startup. If missing/invalid, keep public and user routes alive but make `/admin` auth endpoints fail closed with a generic availability error; do not provision an account automatically.
- [ ] Route `/api/admin/*` through the admin API handler before `handleWithdrawalRequest`; keep normal `/api/withdrawals` session behavior unchanged. Create an isolated admin cookie with HTTPS attributes, narrow path, max age, and no-store responses.
- [ ] Validate request Origin against configured app origin for every mutation; issue and validate CSRF tokens for logout, withdrawal code/verify, review, claim, register, and resolve. Reject content types/methods/body sizes outside the contract.
- [ ] Resolve immutable `withdrawalActorId` from authenticated admin configuration. Ensure it exists in identity store and is in `WithdrawalService` allowlist before invoking any withdrawal API. Build the `AccountUser` for email code challenge from that ID, never from client body fields.
- [ ] Reuse `challenge`, `adminConfirm`, `review`, `claim`, `register`, and `resolve`; pass the independent admin session token so existing five-minute grants are session-bound. Do not relax second-factor checks or double-approver exception.
- [ ] Map errors to stable HTTP status and safe codes; log security events without credentials, challenge codes, session tokens, or full payout addresses. Add admin auth store close to normal shutdown.
- [ ] Static verification: `npm run typecheck`, `npm run build`, and `git diff --check`.
- [ ] Commit: `feat: protect administrator APIs and wire payout controls`.

### Task 3: Add bounded management queries for users, deposits, and all withdrawals

**Files:** Create `src/server/admin/queryService.ts`; modify `src/server/identity/store.ts`, `src/server/funding/store.ts`, `src/server/withdrawals/store.ts`, `src/server/withdrawals/service.ts`, `src/server/api/admin.ts`.

- [ ] Add cursor-based user query with normalized email search, optional registration range, deterministic `(created_at,id)` ordering, capped page size and opaque validated cursor.
- [ ] Add cursor-based confirmed deposit query using only `funding_deposits`; parse stored event payload defensively, filter by owner/network/symbol/time/hash, order deterministically, cap page size, and batch-resolve owner emails. Pending `funding_jobs` must never appear as credited deposits.
- [ ] Add cursor-based all-state withdrawal query. Apply filters before pagination, sort by stable creation time/id, and include terminal states. Return only list projection with masked address.
- [ ] Add withdrawal detail projection from existing `WithdrawalStore.adminGet()` plus ordered `withdrawal_audit`, attempt, and observation history. Ensure list/detail never updates payout state.
- [ ] Keep cross-database joins in `AdminQueryService`: obtain one bounded page of owner IDs then use parameterized identity lookup for only those IDs; preserve empty/missing email as data-integrity error, not cross-user substitution.
- [ ] Validate all filter formats, cursor integrity and maximum range; reject malformed input rather than falling back to unbounded queries.
- [ ] Static verification: `npm run typecheck`, `npm run build`, and `git diff --check`.
- [ ] Commit: `feat: add paginated administrator account queries`.

### Task 4: Build the admin sign-in and user/deposit workspace UI

**Files:** Create `src/client/admin/index.html`, `main.ts`, `api.ts`, `styles.css`, `authView.ts`, `usersView.ts`, `depositsView.ts`, `shared.ts`; modify `scripts/build.ts`, `src/server/index.ts` static route map and CSP as strictly needed.

- [ ] Build a standalone `/admin` page and `/api/admin/auth/session` boot flow. Unauthenticated visitors see username/password login; no Google, ordinary account drawer, registration, or public navigation links.
- [ ] Add accessible admin shell with restrained TraceTrade styling, desktop sidebar/mobile drawer, logout, explicit role/context indicator, visible loading/error/empty states, focus management, and responsive data cards/tables.
- [ ] Add user table with email, registration time, stable internal ID, email/date filters, bounded pagination and URL state. Do not add edit/credit buttons.
- [ ] Add confirmed deposit table with user, network/token, amount, confirmation time, transaction hash, and receiver; mask sensitive address in dense/mobile layouts and allow copying full hash. Clearly distinguish no results from source unavailable.
- [ ] Render all values via DOM text APIs or escaped HTML helpers; external hash links use fixed chain explorer URL selected from validated network and `rel=noopener noreferrer`.
- [ ] Build admin bundle/assets without changing public app bundle behavior. Ensure CSP contains no unnecessary external hosts.
- [ ] Static verification: `npm run typecheck`, `npm run build`, and `git diff --check`.
- [ ] Commit: `feat: add responsive administrator users and deposits views`.

### Task 5: Add withdrawal queue, review, payout registration, and history UI

**Files:** Create `src/client/admin/withdrawalsView.ts`, `src/client/admin/withdrawalDetail.ts`; modify `src/client/admin/main.ts`, `api.ts`, `styles.css`, `src/server/api/admin.ts` only where contract requires.

- [ ] Add filters for email, state, network, token, date range, request ID and transaction hash; provide all states, pagination, masked receiver and amount/fee/total columns.
- [ ] Add a detail drawer/page with quote, full receiver, state timeline, audit actors/reasons, transaction attempts and verification observations. Show no fabricated values for missing history.
- [ ] Add approve/reject with mandatory reason and explicit confirmation. Call existing emailed admin challenge, verify short-lived code, then perform review; update UI only from returned server state.
- [ ] Add claim and external payout instructions; state clearly transfer occurs outside this system. After external transfer, register transaction hash and Transfer log index; show `confirming` until server verifier reports terminal status.
- [ ] Add `needs_attention` detail and the existing two-person resolution protocol; prevent same admin from completing both approvals in the UI and rely on service to enforce it. Never render a “force complete” operation.
- [ ] Disable duplicate in-flight controls in UI while relying on server state machine for actual safety. Handle expired email grant, concurrent state changes, 409, unavailable RPC, and refresh recovery without optimistic “success” state.
- [ ] Static verification: `npm run typecheck`, `npm run build`, and `git diff --check`.
- [ ] Commit: `feat: add audited withdrawal review workspace`.

### Task 6: Document server setup and perform security/implementation review

**Files:** Modify `.env.example`, `README.md`, `docs/` admin operation guide; review all new and modified files from Tasks 1–5.

- [ ] Document versioned admin config, `ADMIN_USERS_FILE`, secure ownership/mode, password hash generation via stdin, username-to-existing-identity mapping, existing payout allowlist/second-factor requirements, backup location, session invalidation, and deployment through existing build/PM2 flow.
- [ ] Include safe first-admin provisioning steps that do not commit actual credentials or hashes. State that a configured admin must map to an existing identity user and current withdrawal allowlist; missing mail/config remains unavailable for payout handling.
- [ ] Review auth boundaries, cookie/CSRF/Origin rules, rate limiting, SQL parameterization, escaping, personal data exposure, audit records, and payout state transitions using `security-review` and `requesting-code-review` workflows. Fix every material finding.
- [ ] Run static verification only: `npm run typecheck`, `npm run build`, `git diff --check`; do not run tests or connect to a production DB/external chain.
- [ ] Confirm working tree includes no API keys, passwords, live config or database files; do not deploy or restart service.
- [ ] Commit: `docs: document administrator console operations`.

## Plan Self-Review

- The approved design’s three sections, separate admin authentication, paginated cross-database read-only data, all-state withdrawal history, email second factor and two-person exception handling are assigned to concrete tasks.
- Current `/api/admin/withdrawals` is handled by `handleWithdrawalRequest` using the ordinary identity session, so Task 2 must register the new admin handler before it and ensure all admin endpoints stop at the new auth boundary.
- Current `WithdrawalService` accepts the normal identity user ID as its admin actor and uses the session token to bind email-verification grants. The plan maps each standalone username to an existing identity ID and passes the standalone admin token; this preserves allowlisting and grant scoping without changing payout accounting.
- Deposits are `funding_deposits` that are already credited; pending scan tasks are deliberately excluded. User and deposit pages have bounded pagination and data minimization.
- The implementation is sequential because shared API routing and auth/principal mapping must settle before query and UI work. No changes to user-facing account flow, existing data, balances, payout policy, or deployment infrastructure are included.

## Execution Handoff

Design is confirmed. Before code changes, ask the user to review this plan and confirm execution mode. Recommended mode: current implementer performs the six tasks sequentially, then completes security/code review, because auth routing and withdrawal principal mapping share existing stateful service boundaries. Do not mark implementation complete based on this plan alone.
