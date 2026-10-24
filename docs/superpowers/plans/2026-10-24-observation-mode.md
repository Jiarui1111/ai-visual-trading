# Observation Mode Implementation Plan

> For agentic workers: use executing-plans to implement this plan task by task; track verification and decisions below.

**Goal:** 在现有 TypeScript 办公室内增加后台独立运行、可追溯和持久化的 Solana 新池观察流程。

**Architecture:** Node 后台调度数据采集与初筛，将候选、规则、角色事件及可选 Jev 数值判断写入 SQLite；只读 API 为前端提供一致快照。示例回放保留在独立入口，观察页面不生成订单或收益。

**Tech Stack:** TypeScript、Node.js 24+、node:sqlite、原生 fetch、现有 esbuild。

**Spec:** [参考产品对齐方案](../../参考产品对齐方案.md)

## Constraints and decisions

- 正式项目命名，业务、服务、测试源码均为 TypeScript；英文提交并推送到既有私有仓库。
- 原参考为多链漏斗；本次先接 Solana。GeckoTerminal 新池是发现来源，池创建时间明确标记为池龄，不冒充代币发行时间；市值缺失时不以 FDV 代替。
- 先做观察闭环。VET 关键链上安全证据、SOCIAL 正文未接入时明确阻断最终选币；可选 Jev 只提供市场结构判断，不越过未完成的审查。
- API 来源固定；不读取第三方登录会话。API 凭证只从环境变量读取，不记录、不返回。
- 使用现有本地工作目录的 feature 分支实施，保留用户本地启动方式。用户已授权后续提交推送；完成审查后合回 main 并推送。

## Tasks

- [x] 1. 定义观察记录类型、版本化初筛规则；测试边界、缺失值、重复代币及时间来源。
- [x] 2. 数据源适配与 Jev 适配；测试外部响应验证、超时/限流、模型答案验证与无密钥状态。
- [x] 3. SQLite 运行记录、年轻池复查、串行调度及事件管线；测试重启恢复、异常记录、并发跳过和持续扫描。
- [x] 4. 只读观察 API、服务启动和停止；测试路由、写方法限制、参数边界、响应不泄漏凭证。
- [x] 5. 默认观察界面和独立回放入口；候选详情、阈值、任务状态、运行历史、断线提示和自动更新。
- [x] 6. 全量类型检查/测试/构建、实际接口尝试、浏览器验证、安全审查；更新运行文档。提交推送记录以 Git 历史为准。

## Review focus

未知数值不能变成零或通过；同名币使用链与合约区分；年轻池复查不能遗失或永久阻塞；上游失败不能显示空市场；并发扫描和旧页面请求不能覆盖新状态。停止服务应等待当前请求中止并保存结果；观察模式没有成交与收益。

## Execution record

- Plan created after user approved the reference design and requested implementation.
- Initial live probe: GeckoTerminal connection failed locally; TypeSafe documentation is reachable, API host returned HTTP 451. Adapters must preserve these failures as source/model errors; fixture tests do not prove live connectivity.
- Tasks 1–5 complete: source normalization and arithmetic thresholds, optional Jev market adapter, SQLite ownership/recovery/rechecks, serial scheduling, read-only APIs, observation UI and independent replay.
- Ruling: this increment delivers the persistent observation foundation. Chain/social evidence and CHIEF's final model selection remain blocked rather than being simulated; they need separate adapters and verified upstream access. The full observation stage in the product spec is not yet complete.
- `npm run check`: typecheck, 29 tests and build passed. `npm audit --audit-level=high`: 0 vulnerabilities.
- Local service restart preserved two actual failed-source runs. Duplicate database ownership was rejected with a readable message. No candidate response was fabricated to replace the failed external call.
- Browser CDP checks: source-error screen, fixture candidate identity, unsafe symbol escaped, historical selection, 390px width, restored polling and independent replay all verified. Replay still reconciles $1,006.18 and two fills. No browser runtime exceptions. Fixture data was intercepted only in the temporary browser test, not shipped as observation data.
- Review findings resolved: persisted pageshow now restarts polling (negative control failed before fix); nested shutdown cleanup closes HTTP and storage even if final persistence fails. Active cancellation regression was also verified with a failing negative control and restored implementation.
- Independent review: observation_review found no remaining important concrete correctness or security issue after the fixes.

## Security review

Security-sensitive changes: YES — external APIs, environment credentials, SQLite and read-only HTTP routes. Reviewed scope is the local observation application.

| OWASP area | Result | Evidence |
| --- | --- | --- |
| Access control | PASS for local scope | Listen on 127.0.0.1; observation routes are read-only; static file allowlist excludes environment and database files |
| Cryptographic/data exposure | PASS for scope | HTTPS upstreams; server-only environment key; API snapshots and persisted model outputs omit credentials |
| Injection | PASS | Prepared SQL statements; candidate text/metadata escaped or assigned through textContent |
| Insecure design | PASS for scope | Unknown checks block selection; observation cannot place orders; process ownership and serial scans |
| Configuration | PASS | Config bounds checked; no client-controlled upstream URL; readable startup errors without stack traces |
| Dependencies | PASS | No new dependencies; npm audit reports 0 vulnerabilities |
| Authentication failures | N/A | No accounts/auth flow or remotely bound service added |
| Data integrity/deserialization | PASS | Bounded upstream bodies/timeouts; structured number validation; nested client response validation |
| Logging | PASS for scope | Run/event timestamps and source/model error codes persisted; raw HTTP error bodies and keys not logged |
| SSRF | PASS | Fixed external origins, validated/encoded pool paths, redirects rejected |

Review status: PASS within the implemented local observation scope. Live market connectivity and valid-key Jev integration remain unverified external dependencies, explicitly recorded in the running guide.
