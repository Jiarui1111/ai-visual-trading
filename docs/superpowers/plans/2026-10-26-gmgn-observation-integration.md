# GMGN Observation Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 将当前观察模式改为 GMGN 单来源，并为候选补齐可追溯的详情、安全与交易池证据。

**Architecture:** 保留现有来源接口，将启用来源与历史来源类型分开；新增 GMGN 共用请求客户端及取证服务。扫描分为榜单基础初筛、最多三币取证、完整数值检查，AI 仍使用既有判断入口；缺少必要审查时继续阻断选币。

**Tech Stack:** TypeScript、Node >=24、原生 fetch、SQLite、esbuild，无新增生产依赖。

**Spec:** `docs/superpowers/specs/2026-10-26-gmgn-trading-office-design.md`

## Global Constraints

- 当前唯一来源是 GMGN；Solana、1h、前 20 项、成交量降序；默认扫描间隔 900 秒。
- 各模块保留独立适配接口，后续接入其他来源不要求改写角色业务逻辑。
- 保留历史三来源及无榜单元数据记录的可读性，不删除已有数据库。
- 每轮最多对 3 个基础初筛未被拒绝的候选取证，按榜单位置升序；其余保留未深入审查状态。
- 1h/24h、token/pool、代币创建时间/池创建时间分开；未知不等于零或通过。
- SOCIAL 仅记录项目链接及未核验状态，不调用未接入的社交内容工具。
- 保持前后端 TypeScript 和正规命名；凭证仅存服务端；当前不接真实资金。

## Scope boundary

本计划实现第一阶段中的**来源与证据子系统**，可独立交付：只有 GMGN 发起请求，候选可查榜单、取证及初筛记录。完整 Solana AI 问题集与 CHIEF 选币属于下一个计划；自动模拟账户、退出与真实 K 线属于后续计划。执行完本计划不能宣布交易办公室已全部完成。

保留现有市场判断的两道问题和原有阈值，修复其输入对旧来源结构的依赖；不扩大判断权限。即使市场判断通过，必要链上 AI 审查未实现时 CHIEF 仍为 blocked，不能生成买入计划。

## Review Focus

1. 新服务打开旧三来源数据库，历史记录仍可选中并展示原始来源。
2. 初筛所需的池龄和 24h 字段暂缺时，候选仍会进入补证，不因旧流程提前丢弃。
3. GMGN 限流、认证失败及进程停止时，不继续发起后续取证请求，也不产生假安全结论。
4. 返回了其他合约或其他链的数据时拒绝该证据，不能挂到当前候选。
5. 含脚本或模型指令的代币名称、描述和链接只能作为外部数据，不能执行或泄露凭证。

## File structure and contracts

- `src/shared/observation.ts`：保留历史 `MARKET_PROVIDERS`，新增 `ACTIVE_MARKET_PROVIDERS = ['GMGN']`；新增可选 `CandidateObservation.evidence`，不破坏旧记录。
- `src/shared/gmgnEvidence.ts`：`EvidencePart`、`GmgnEvidence` 契约。part 包含 endpoint、fetchedAt、state（ready/failed/skipped）、errorCode、raw；evidence 包含 tokenId、info/security/pool 三份 part 及 normalized。
- `normalized` 字段：volume24hUsd、trades24h、poolAddress、poolCreatedAt、mintRenounced、freezeRenounced、top10HolderRate、devHolderRate、projectX。数字或布尔未知时为 null；比率限定 0～1；不把风险评分解释为胜率。
- `src/server/sources/gmgn/client.ts`：`GmgnClient.get(path: GmgnReadPath, params: Record<string,string>, signal: AbortSignal): Promise<unknown>`；只允许 rank、info、security、pool_info 四条固定只读路径。
- `src/server/sources/gmgn/trending.ts`：迁移既有 `GmgnTrendingSource`，使用共用客户端，保留 `TrendingProvider.collect` 契约。
- `src/server/sources/gmgn/evidence.ts`：`GmgnEvidenceSource.collect(token: ObservedToken, signal: AbortSignal): Promise<GmgnEvidence>`；顺序读取 info/security/pool，逐项保留结果。
- `src/server/observation/evidenceReview.ts`：`applyEvidence(token: ObservedToken, evidence: GmgnEvidence): ObservedToken` 及权限检查；不覆盖榜单原始快照。
- `src/client/observation/evidence.ts`：证据详情与明确的社交未核验说明；使用既有 HTML 转义。

## Task 1: GMGN-only runtime with legacy compatibility

**Files:** Modify shared observation/validation、sources/trendingMarket、server index/config、client observation/sources、runner、.env.example；更新对应 fixtures 和 tests。

**Interfaces:** 继续使用 `MarketSource.collect(signal): Promise<MarketBatch>`；聚合器接受非空、不重复的已知来源列表；运行任务与当前来源卡片只初始化 ACTIVE_MARKET_PROVIDERS。

- [x] 写失败测试：只配置 GMGN 可以构造聚合器；本轮只有一份 report；不创建 OKX/GeckoTerminal 客户端；历史三来源记录通过验证，历史来源标签不丢失。
- [x] 运行 `node --experimental-strip-types --test tests/hourlyTrendingSources.test.ts tests/observationRunner.test.ts`，确认失败来自当前强制三来源逻辑。
- [x] 修改启用来源、启动配置、运行文案和页面卡片。报告验证接受 1～3 个已知且互不重复来源，仍拒绝空/重复/未知来源。旧适配器保留为非启用代码，不进行无关删除。
- [x] 同一测试命令及 `npm run typecheck` 通过后，以 `Switch observation runtime to GMGN only` 提交。

## Task 2: Shared GMGN client and bounded request scheduling

**Files:** Create sources/gmgn/client.ts、trending.ts；Modify sources/gmgn.ts 调用位置、http.ts；Create tests/gmgnClient.test.ts。

**Interfaces:** `GmgnClient.get` 负责固定主机、路径白名单、鉴权及信封校验；实例共享串行队列，相邻请求开始至少间隔 1000ms；允许注入 fetcher/clock/sleep 做确定性测试。

- [x] 写失败测试：保留 rank 的 Solana/1h/20/volume 参数及服务端 X-APIKEY；无 Key 不请求；非法路径拒绝；并发请求按序启动且间隔不少于 1000ms；取消在排队时生效。
- [x] 补充测试：429 读取 X-RateLimit-Reset 或合法 reset_at，保存冷却截止时间；本轮不自动重试，后续排队请求在冷却期直接返回 rate_limited。401/403 停止该轮取证；错误和持久化 URL 不含 Key。
- [x] 运行新增测试观察失败，再实现客户端。复用既有 15 秒超时、2MiB 响应上限、禁止重定向；根据官方响应区分业务失败。外部错误正文不直接显示。
- [x] 运行新增测试及既有 marketSource/hourlyTrendingSources 测试，通过后以 `Centralize GMGN requests and rate limit handling` 提交。

## Task 3: Candidate evidence and two-stage screening

**Files:** Create shared/gmgnEvidence.ts、sources/gmgn/evidence.ts、observation/evidenceReview.ts、tests/gmgnEvidence.test.ts；Modify observation/rules.ts、runner.ts、shared observation/validation、storage tests。

**Interfaces:** `GmgnEvidenceSource.collect` 与 `applyEvidence` 使用上述契约；新增 `evaluateBasicCandidate(token: ObservedToken): RuleCheck[]` 仅检查已有 liquidity/marketCap，缺失项为 unknown 而非 rejected。完整检查继续使用 `evaluateCandidate(token, now)`。

- [x] 核对官方客户端和 token 技能的 info/security/pool 参数、响应及权限字段；以已确认结构制作脱敏测试响应，不猜测字段；不明字段保持 null。
- [x] 写失败测试：榜单缺少池龄及 24h 时仍为前 3 个基础幸存者取证；第 4 个明确未深入审查；info 提供的 24h 指标不改变榜单 1h 值；没有池创建时间则池龄 unknown。
- [x] 写失败测试：跨链/错合约证据拒绝；任一 part 失败保留其他证据；限流、认证失败和取消停止后续请求；空的 Solana honeypot 不代表安全；mint/freeze 未放弃则阻断，未知则 incomplete。
- [x] 实现标准化与两阶段取证。浓度指标保留平台口径，暂不自称已排除池子；完整检查或权限检查未通过不进入模型判断。原始证据使用可选字段写入现有 JSON 存储，不破坏旧数据。
- [x] 运行 `node --experimental-strip-types --test tests/gmgnEvidence.test.ts tests/observationRules.test.ts tests/observationRunner.test.ts tests/observationStore.test.ts`，确认通过；提交 `Add GMGN candidate evidence and staged screening`。

## Task 4: Honest AI inputs and evidence presentation

**Files:** Modify judgments/jevMarketJudge.ts、client observation/render.ts、client observation/sources.ts、shared observationValidation.ts；Create client observation/evidence.ts；更新 judgment/client 验证测试与运行文档。

**Interfaces:** 保留 `MarketJudge.evaluate(token, signal)`，市场涨跌幅改读规范化 priceChange1hPercent；新增字段仍保持旧记录可读。证据展示通过独立渲染函数，沿用 escapeHtml。

- [x] 写失败测试：GMGN 规范化 1h 涨跌幅进入模型输入；24h 数据未知仍为 null；输入不再固定宣称 pool-only，而是说明实际数据范围和安全/社交限制；两道既有问题及阈值不变。
- [x] 写失败测试：新证据记录通过验证，非法布尔/比率/状态被拒绝；旧记录无 evidence 仍可读；恶意代币名/描述不执行；SOCIAL 未接通时始终显示未核验，不显示社交评分。
- [x] 展示取证时间、接口、字段口径、失败原因、原始证据及模型答案。CHIEF 保持 blocked，文字明确后续问题集尚未接入，不把数据齐全等同安全通过。
- [x] 更新 README、观察模式运行说明、参考对齐方案的已完成状态与配置。运行针对性测试后提交 `Show GMGN evidence and normalize market judgment inputs`。

## Task 5: Integration verification and delivery

**Files:** 更新本计划执行记录及运行说明；无需新增产品依赖。

- [x] 运行 `npm run check`，类型、测试及构建全部通过；运行 `git diff --check`。
- [x] 浏览器验证新单来源卡片、候选证据、原三来源历史记录、移动端布局与回放；使用测试浏览器拦截响应时明确区分夹具和实网。
- [x] 无秘密输出地检测本地凭证是否已配置。有凭证时用隔离临时数据库验证真实榜单及最多 3 币取证；没有凭证时记录未配置，不能声明真实联调通过。
- [x] 按 security-review 审查请求、凭证、外部内容与持久化；按 requesting-code-review 做独立最终审查并解决具体发现。
- [x] 英文提交、推送 main，确认本地与远端 SHA 一致，说明已完成的来源与证据能力，以及仍未启用的选币与成交。

## Self-review

覆盖设计第一阶段的来源、取证、旧输入修复和真实状态展示。Solana AI 审查与 CHIEF 选择明确保留给后续计划，不让本次局部交付伪装为完整闭环。第二阶段模拟账本及第三阶段图表同样后续实施。五项 Review Focus 均有对应测试步骤；代码接口遵循现有 MarketSource/MarketJudge，历史类型与当前配置不混用。


## Execution record

- Implementation used an isolated feature branch in the clean existing checkout; the skill helper scripts were absent, so progress was maintained manually in an ignored ledger. No product behavior depends on those helpers.
- Task 1: single-source regression failed before implementation; full check passed 40 tests afterward. Active sources are distinct from the historical provider union.
- Task 2: client tests failed before implementation; 16 targeted tests plus type checking passed. All GMGN readers share one queue and server-only authentication.
- Task 3: evidence/runner tests failed before implementation; 17 targeted tests plus type checking passed. Official token fields were checked against upstream documentation and client source.
- Task 4: normalized model input and evidence rendering/validation tests failed before implementation; final full check passed 52 tests, type checking and build. Rule version changed to v3; historical data remains readable.
- Browser: current GMGN source card, escaped evidence details, historical three-source records, 390px layout, restored polling and separate replay passed. No runtime exceptions. Fixtures were supplied only through browser request interception, never persisted as live data.
- Live smoke: actual local API returns one GMGN source with not_configured. No local .env or GMGN/model keys were available, so authenticated live responses remain unverified.

### Security review

Security-Sensitive: YES. Reviewed by implementation author, with independent whole-branch review separately requested.

| Check | Result |
| --- | --- |
| Injection | No shell execution from metadata; existing parameterized SQLite writes retained |
| Authentication | Keys only in server request headers; no wallet/signing keys requested |
| Cryptography and data exposure | Fixed HTTPS host, redirects rejected, auth not stored in source URLs |
| XML/external entities | Not applicable; only bounded JSON parsing |
| Access control | Existing loopback-only read API and static allowlist retained |
| Configuration | Explicit missing-key errors; no default credentials or raw upstream error text |
| XSS | External text and raw JSON escaped before HTML display; browser malicious fixture checked |
| Deserialization/integrity | Evidence identity, states, boolean/range fields and legacy response validation checked |
| Dependencies | No new dependencies; npm audit reports 0 vulnerabilities |
| Logging/monitoring and SSRF | Source/part failures persisted; fixed path whitelist, 15s timeout, 2MiB cap; no metadata URL fetching |

No concrete security findings from the author review. Authenticated provider availability cannot be certified without real credentials.


### Independent review and final verification

- Independent whole-branch review found one Important issue: bodyless, oversized or unreadable 401/403/429 bodies bypassed authoritative HTTP classification.
- Added a regression that failed with three requests instead of one, fixed classification, then verified all nine status/body combinations stop subsequent evidence calls and preserve 429 cooldown.
- Final `npm run check`: 53/53 tests passed, TypeScript checking passed, build passed. `git diff --check` passed; npm audit found 0 vulnerabilities.
- Reviewer deferred full chain AI/CHIEF, simulated trading/K-lines, and credential-based live interoperability because they are outside this scoped deliverable or not verifiable here. Those boundaries stand; none is reported as shipped or live-verified.
- No minor findings were deferred. The review fix is verified by the regression and full suite; no second review cycle was needed.
- Delivery uses English commits and the standing authorization to push the verified result to main. Git history records final SHAs.
