# AI Candidate Decisions Implementation Plan

> For agentic workers: use executing-plans inline, TDD per task, then one independent whole-branch review.

**Goal:** 在 GMGN 真实观察流程中完成市场判断、Solana 平台风险判断与 CHIEF 最多单币选择，保存可解释的拟交易意向，不执行订单。

**Architecture:** 保留 MarketJudge 接口及历史记录，新增独立 ChainJudge、CandidatePicker，固定问题集与阈值集中版本化。模型调用共用 JevClient；决策工作流从 ObservationRunner 拆出；前后端共用响应校验与新记录类型。

**Tech Stack:** TypeScript、Node >=24.5.0、原生 fetch、SQLite、esbuild；不增加依赖。

**Spec:** `docs/superpowers/specs/2026-10-26-gmgn-trading-office-design.md`。用户已确认下一步为 AI 审查与选币，并要求继续实施，沿用本会话直接实现和英文提交推送的方式。

## Global constraints and concrete decisions

- 只使用当前 GMGN Solana 候选，每轮最多深入审查 3 个；已有市场问题和阈值不变。
- 本轮不实现 SIZE 金额计算、订单、账本、收益、退出或社交正文抓取。
- Key 缺失、模型失败或格式非法时阻断，不把失败当作“不值得交易”，不伪造答案；任一模型调用失败停止本轮后续 AI 调用及选币。
- 每个新风险审查要求 GMGN 三份证据 ready、铸币及冻结权限明确放弃、平台前十集中度已知、必要市场指标齐全。各采集时间距审查时不超过 20 分钟且不在未来；不重新解释历史数据为当前证据。
- 平台集中度、风险信号不是已剔除池子的独立链上审计。输入明确口径，不让模型猜测缺失事实。
- 新问题集 `solana-risk-v1`：集中度构成退出风险的概率 <=0.55；已有洗量/内幕等可用平台信号提示人为活动风险的概率 <=0.40。没有任何可用人为活动信号时不调用该组、候选保持 incomplete。
- 策略版本 `observation-ai-v1`，阈值是初始可验证配置，不代表有效性已证实。
- `pick-v1` 同次调用 Choice（候选选项 c0..cN）与 Noul（是否存在值得研究的交易机会）。验证完整选项集合、概率范围、和约等于1（误差<=0.001）、被选项为最高概率选项。
- worth >=0.65；多候选 confidence >=0.60；单候选不依赖 Choice confidence，但仍需 worth。不重新按其他字段改选胜者。
- 选中只产生 `proposed` 拟交易意向：候选唯一标识、时间、问题/策略/模型版本、输入与答案、资料缺口、仓位系数。没有金额/订单/收益。
- SOCIAL 始终 unverified；系数先固定0.60。开发者持仓等非关键辅助字段缺失再乘0.40；页面明确展示。系数不绕过关键安全检查。
- 所有新字段可选或新联合分支，旧记录保持可读；`review_passed` 区分完成审查和待审查。

## Review focus

1. 模型返回未知选项、缺概率、多概率、非有限数、概率和错误、Choice 选中非最高项，应拒绝整次响应。
2. 第一个候选通过、第二个模型失败时，CHIEF 仍不能选第一个。
3. 唯一候选 Choice confidence=1 不能替代 worth；低 worth 正常不交易。
4. 缺失权限/集中度/活动信号、过期或跨候选证据不能被 AI“补齐”后选中。
5. 旧三来源历史与虚构回放不得显示成新 AI 决策，重启中断的任务不得保留可执行意向。

## Files and interfaces

- `src/shared/aiDecision.ts`：ChainJudgment、PickJudgment、SelectionProposal、ObservationDecision。
- `src/shared/aiDecisionValidation.ts`：新答案和决策校验；被选 tokenId 必须对应本轮 review_passed 且两份判断均通过的候选。
- `src/server/judgments/policy.ts`：阈值、版本、问题与数据缺口系数。
- `src/server/judgments/jevClient.ts`：共用固定 HTTPS 调用、无密钥阻断、答案基础验证及脱敏日志。
- `src/server/judgments/candidateState.ts`：命名字段、明确来源、缺失和新鲜度；只发送相关数值，不传不可信描述/链接正文。
- `src/server/judgments/jevChainJudge.ts`：`ChainJudge.evaluate(candidate, signal): Promise<ChainJudgment>`。
- `src/server/judgments/jevCandidatePicker.ts`：`CandidatePicker.pick(candidates, signal): Promise<PickJudgment>`。
- `src/server/observation/decisionWorkflow.ts`：顺序审查与选币，事件保存，失败保持 blocked；不让 runner 继续变大。
- `src/client/observation/decision.ts`：风险答案、阈值、CHIEF 结果和资料限制的展示。

## Task 1: Policy, schemas and model adapters

- [x] 编写失败测试：链风险标准输入与阈值边界；Choice 完整验证；单币 worth；无 Key；上游失败；不泄密；过期/缺失/身份不匹配。
- [x] 运行新增测试观察失败。
- [x] 实现共享类型、策略模块、JevClient、输入构造、ChainJudge 与 CandidatePicker；保留原 MarketJudge 契约，复用客户端。
- [x] 运行针对性测试及类型检查。提交 `Add structured Solana risk and candidate selection adapters`。

## Task 2: Observation decision workflow

- [x] 编写失败测试：三币审查到单币 proposed；全部被拒与模型主动 no_trade；任一模型失败后停止；无配置 blocked；证据缺失不进入模型；取消/重启不执行订单。
- [x] 运行失败测试。
- [x] 拆出决策工作流，接入现有 runner 和启动配置；保存各次答案与事件。已有 GMGN 采集与规则检查不扩权。
- [x] 测试、类型检查通过；提交 `Connect AI review and CHIEF proposals to observation runs`。

## Task 3: Validation, page and historical compatibility

- [x] 编写失败测试：旧记录通过；合法新记录通过；非法/错身份/未通过审查的 proposed 被拒；外部模型名安全转义。
- [x] 实现共享校验与页面详情，新增审查通过状态、风险与选币原始输入、阈值版本和未下单标签。
- [x] 更新文档，明确模型待配置、仅拟交易意向及社交缺口。
- [x] 类型、测试、构建通过，提交 `Display AI review evidence and proposed selections`。

## Task 4: Verification and delivery

- [x] `npm run check`、`git diff --check`，依赖审计；核对所有 Review Focus。
- [x] 浏览器夹具验证 proposed/no_trade/blocked、旧历史、移动端和回放。夹具只用于测试浏览器，不进入真实数据库。
- [x] 本机无模型凭证时用真实 GMGN 测试无配置阻断；不宣称模型实网成功。若 Key 后续可用再做真实模型联调。
- [x] 安全审查与独立最终代码审查，修复实际问题；英文提交并推送 main。

## Execution record

Scope and inline execution follow the user's confirmed next step. Progress is tracked in this plan and task commits; no unavailable helper scripts are required. Model credentials are not fabricated or requested through chat.

Primary API schema verified on 2026-10-28: https://api.typesafe.ai/openapi.json ; question primitives and request shapes follow the official schema, not inferred SDK behavior.


### Verification and review — 2026-10-28

- Final `npm run check`: TypeScript check, 70 tests, and client/server build passed. `git diff --check` passed.
- Browser checks passed: proposed/no_trade/blocked, prior history, 390px layout, escaped model labels, replay, and no browser exceptions. Proposal fixtures were intercepted only in the test browser, never stored as real observations.
- Real GMGN smoke run returned 20 candidates and collected details for the bounded shortlist. With TYPESAFE_API_KEY absent, AI remains honestly blocked. No live model success or actual trading is claimed.
- One independent whole-branch review returned two important findings. Regression tests reproduced both before fixes: evidence expiring during CHIEF could create an unreadable proposal, and saved proposal validation accepted missing activity signals or failing numeric market facts. Shared evidence validation now checks actual facts in both paths; CHIEF rechecks at the exact proposal timestamp. Both regression tests pass. A blocked decision can retain the successful CHIEF answer without retaining a proposal.
- Historical evidence is evaluated at recorded timestamps, and proposed evidence at proposal creation time, so old records do not expire merely because they are viewed later.
- Review scope remains observation only: strategy profitability, live model calibration, social content, independent on-chain auditing, order sizing, accounting, and execution are not verified or implemented by this change.

### Security review

Security-Sensitive: YES. Reviewed by the implementing agent using security-review; all 10 checklist categories considered.

| Category | Result |
| --- | --- |
| Injection | No new SQL or shell execution; model input uses structured numeric fields. |
| Authentication | API credential stays server-side; this local observation service adds no login or credential endpoint. |
| Sensitive data | Fixed HTTPS model endpoint; no keys or upstream response bodies in runtime logs. Local .env ignored and untracked. |
| XML external entities | Not applicable; JSON only. |
| Access control | Existing local read-only API unchanged; proposals cannot authorize orders. |
| Configuration | Missing model credentials block calls; timeouts, cancellation and bounded response size remain enforced. |
| Cross-site scripting | All displayed model labels, decisions and raw JSON are escaped; malicious-label regression passes. |
| Deserialization | Model probabilities, choices, versions, identities and required evidence are validated; review gaps fixed. |
| Dependencies | No dependencies added; npm audit and npm audit --omit=dev report 0 vulnerabilities. |
| Logging | Request IDs, versions, timing and safe error codes are logged; credentials are omitted. |

Security Review Status: ISSUES_FIXED. No unresolved critical/high findings. Public multi-user deployment requires its own authentication and deployment review; this delivery remains local observation functionality.
