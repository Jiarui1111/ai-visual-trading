# Hourly Trending Sources Implementation Plan

> For agentic workers: use executing-plans inline, record verification below, and request a fresh final code review.

**Goal:** 将候选发现统一为 Solana 的 GeckoTerminal、GMGN、OKX 三份 1h 热门榜。

**Architecture:** 三个只读适配器并行请求固定官方入口，聚合器按链与合约去重并保留各来源排名、时间、范围和原始快照。每个来源独立报告成功、失败或未配置；部分失败不会丢掉已成功结果。保留旧 SQLite 记录的可读性。

**Tech Stack:** 现有 TypeScript、Node fetch、node:crypto、SQLite、esbuild，无新增依赖。

**Spec:** 用户已明确确认“都用热门、都先用 1h、先做”；现有观察与回放界面继续适用。

## Scope and decisions

- 榜单固定 1h，扫描间隔继续由 SCAN_INTERVAL_SECONDS 控制，默认约 15 分钟。
- GeckoTerminal 使用 trending_pools + duration=1h；GMGN 使用正式 OpenAPI market/rank + interval=1h；OKX Hot Tokens 使用 rankingType=4、rankBy=15、rankingTimeFrame=2、chainIndex=501。各来源先取前 20 项。
- 来源指标范围区分 pool/token；1h 成交量、交易次数不能填入 24h 字段。GMGN 与 OKX 没有池地址时保持 null，不拿代币地址冒充池地址。
- 合并仅按唯一代币标识；不同来源的数值整份保留，主快照优先 GeckoTerminal、再 GMGN、再 OKX。同来源多个池选择更高流动性快照，排名仍保持榜单位置。
- 当前筛选阈值保持原有口径并明确展示。热门币可能被现有池龄/市值规则拒绝或因为 24h 指标缺失而待检查；不伪造指标以让它通过。
- 默认扫描只发现热门榜候选；不再通过旧新池或独立池复查引入额外候选。新记录的年轻池等待以后榜单再次出现；旧复查队列不再参与发现。
- GMGN Key 与 OKX Key/Secret/Passphrase 仅在服务端环境配置。凭证缺失标记 not_configured，响应、来源 URL、数据库和错误中不得包含密钥或签名。
- 旧记录缺少榜单元数据时按历史记录展示，不补造 1h 标签或排名。

## Tasks

- [x] 1. 来源契约与三份榜单适配：测试确切参数、鉴权、字段口径、空数据与业务错误；先失败再实现。
- [x] 2. 聚合器与后台：测试同币多源合并、同名币隔离、单源/全部失败、独立状态、取消和持久化兼容。
- [x] 3. 页面与配置：三来源状态卡、候选来源标签、排名与多源详情、旧记录验证；环境示例与文档同步。
- [x] 4. 类型检查、测试、构建、来源连通尝试与浏览器检查；安全审查和独立代码审查；英文提交推送 main。

## Review focus

1h 与 24h 不混用；token 与 pool 不混用；部分失败时不能宣布整个市场为空；排名与指标来源必须可追溯；旧数据库记录不能导致新页面拒绝加载；所有凭证和签名仅用于请求头。

## Sources verified

- https://docs.coingecko.com/reference/trending-pools-network
- https://github.com/GMGNAI/gmgn-skills/blob/main/src/client/OpenApiClient.ts
- https://github.com/GMGNAI/gmgn-skills/blob/main/src/client/signer.ts
- https://github.com/GMGNAI/gmgn-skills/blob/main/skills/gmgn-market/SKILL.md
- https://web3.okx.com/onchainos/dev-docs/market/market-token-hot-token
- https://web3.okx.com/onchainos/dev-docs/home/api-access-and-usage

## Execution record

User approved implementation. Work proceeds on feat/hourly-trending-sources in the existing clean working directory. Prior authorization covers English commits and pushing the reviewed result to the private GitHub repository.


### Verification and review

- `npm run check`: TypeScript checking, 39 tests and production build passed. Tests cover official request parameters, signatures, missing credentials, source isolation, merge provenance, interval/scope labels, persistence and legacy validation.
- Browser checks: three source cards, merged source ranks, escaped external token names, desktop/mobile layouts, history restoration polling and replay mode passed; no runtime exceptions. Ranking fixtures were intercepted in the test browser only.
- `npm audit`: 0 vulnerabilities. `git diff --check`: passed.
- Live connectivity: GeckoTerminal failed from this machine; GMGN and OKX credentials are not configured. Authenticated live ranking responses have not been verified. Source status reports expose these limits rather than substituting sample candidates.
- Security review: fixed upstream URLs, bounded fetch duration/response size, server-only credentials/signatures, sanitized upstream errors, escaped external content and read-only observation endpoints checked. No authentication/database schema/dependency expansion. No concrete security findings.
- Independent final code review: APPROVE / CLEAR. Two subsequent small presentation improvements (token/pool metric labels and ranking method/completion time) are covered by the final checks.
- Changes prepared for an English commit and push to main under the standing user authorization; Git history records the resulting commit.
