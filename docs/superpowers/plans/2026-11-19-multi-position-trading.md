# Multi-position Trading Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 每轮买入全部符合条件且尚未持有的合约，支持多持仓、逐仓退出和准确的资金结算。

**Architecture:** 账户以持仓数组和逐仓风险记录为新数据来源；批次保存逐合约决策及成交结果，每笔订单使用最新现金并在独立事务内完成。数据库按任务与合约唯一去重，历史单仓数据通过兼容读取保留，不重写历史成交。

**Tech Stack:** TypeScript、Node.js >=24.5.0、node:sqlite、现有 HTML/CSS 客户端、现有 GMGN 与百炼适配器；不新增运行依赖。

**Spec:** `docs/superpowers/specs/2026-11-19-multi-position-trading-design.md`（用户已确认）。

## Global Constraints

- 同链、同合约最多一笔未平仓持仓；卖出后可以重买；同名不同合约分开处理。
- 每轮结束后等待 10 分钟，仍获取 Solana 1h 热门榜的 20 个合约并全部取证。
- 池龄不限制；市值和流动性均大于 5,000 美元。
- 市场动量消耗评分不高于 0.90、流动性适配评分至少 0.30；集中度风险评分不高于 0.80、活动操纵风险评分不高于 0.75。
- 每个未持有的审查通过候选独立进入 CHIEF，值得交易评分至少 0.20，不再进行批次唯一获胜者筛选。
- 单笔预算：最新剩余现金的 5% × 现有系数 0.6 或 0.24，并受主池流动性预算限制；最小订单 5U。
- 买卖手续费各 0.3%、滑点各 0.5%；止损 10%、止盈 20%、最长持仓 60 分钟；逐仓检查目标约 30 秒，保留来源限流与真实报价时间。
- 买卖仅在内部账本执行；停止禁止新增买入，全部平仓后才返还余额且只返还一次。
- 保留全部现有用户、资金、持仓与历史记录。实施期间不运行新代码连接正在使用的真实本机数据库，不另起服务、不清空数据库。
- 英文 commit；运行实现和测试使用 TypeScript；页面文案及新增翻译沿用现有语言体系，不增加不正式产品命名。

## Review Focus

- 事务竞争与重复计划：同合约不能因重复扫描、重启或并发请求重复扣款。（Task 2、4）
- 旧卖出按钮及遗留请求：关闭原 positionId，不能关闭后来重买的同合约。（Task 3、5）
- 一仓来源失败：其他仓继续估值和退出，缺失报价不能伪造为零。（Task 3、5）
- 停止发生在订单取报价期间：停止落库后不能买入，未平仓不能释放资金。（Task 3、4、6）
- 迁移失败或二次启动：旧 DCTC 与账本完整保留，不重建单仓唯一索引，不产生半迁移。（Task 2、6）

## 文件与接口约定

新增职责文件：`src/shared/tradingAccount.ts` 负责新旧账户读取适配；`src/shared/batchTrading.ts` 负责批次逐合约结果；`src/server/funded/multiPositionMigration.ts` 负责事务迁移；`src/server/trading/batchEntryWorkflow.ts` 负责顺序准备并成交。已有账本、退出、渲染文件继续按其现有职责修改。

新字段与接口固定如下，后续任务使用相同名称：

- `PaperAccountSnapshot.positions?: PaperPosition[]`、`positionRisks?: Record<string, PaperRiskState>` 为新版数据；`position?: PaperPosition | null`、`risk?` 仅兼容历史。新版写入者省略旧字段，不维护双份状态。
- `openPositions(account: PaperAccountSnapshot): PaperPosition[]`、`positionRisk(account, positionId): PaperRiskState | undefined` 位于 `tradingAccount.ts`。显式新数组优先；若同时有新旧字段且含义矛盾，校验拒绝。风险必须匹配 positionId。
- `CandidateTradingResult`：`tokenId`、`status: 'pending'|'skipped'|'rejected'|'failed'|'proposed'|'filled'`、`reason`、可选 `positionId`、`decision: ObservationDecision` 和 `entry: PaperEntryResult`。只有需要该字段的状态携带对应值。
- `ObservationRun.candidateResults?: CandidateTradingResult[]`；批次 `decision={status:'batch',reason:string}`，历史单币 decision/paperEntry 仍可读。`ObservationDecision` 本身继续表示一个候选的判断，批次摘要另用 `BatchDecision`，避免递归。
- `entryIntent(run: ObservationRun, tokenId: string): Extract<ObservationDecision,{status:'proposed'}> | null`、`entryResult(run, tokenId): PaperEntryResult | undefined` 位于 `batchTrading.ts`，统一读取批次和历史单币结果，不产生独立虚构扫描。
- `TradingAccountRepository.exits.listContexts(): PositionContext[]`，`PositionContext={position:PaperPosition,token:ObservedToken,poolAddress:string}`。已有 `context(positionId?)`、`assess(quote,now,manual?,positionId?)`、`fail(code,now,positionId?)`、`setRisk(state,positionId?)` 增加可选目标；多仓且未指定目标时拒绝。`sell(positionId,quote,now,manual?)` 必须按目标持仓查询。
- `FundedAccountView.pendingSellPositionIds: string[]` 为当前待卖出集合；新控制状态仅写 run/stop，历史 sell 在迁移时按原 positionId 转为逐仓请求。

---

### Task 1: 共享多仓快照、批次结果与历史适配

**Files:** Create `src/shared/tradingAccount.ts`, `src/shared/batchTrading.ts`, `tests/multiPositionTypes.test.ts`; modify `src/shared/paperTrading.ts`, `src/shared/observation.ts`, `src/shared/aiDecision.ts`, `src/shared/paperTradingValidation.ts`, `src/shared/observationValidation.ts`, `src/shared/strategy.ts`, `src/shared/fundedStrategy.ts`, `src/shared/fundedValidation.ts`。

**Interfaces:** 产出上节字段、`openPositions`、`positionRisk`、`entryIntent`、`entryResult`；`accountEquity(account,now)` 接口不变，改为汇总所有有效逐仓净卖出估值。

- [x] **Step 1: 写失败测试。** `multiPositionTypes.test.ts` 断言旧 position=P 适配为 `[P]`；新 positions=A/B 保留两仓；重复 tokenId、重复 positionId、冲突的新旧字段拒绝。现金 900、A 净值 60、B 净值 55 时净值为 1015；B 报价过期、缺失、未来时间或风险归属错误时净值为 null，不能返回 960。旧批次前单币记录、新批次含逐币结果的序列化都能读取；错误 tokenId/proposal/entry 配对拒绝。
- [x] **Step 2: 运行红测。** `node --experimental-strip-types --test tests/multiPositionTypes.test.ts`；预期新接口/规则断言失败。
- [x] **Step 3: 实现接口与校验。** 新版账户守恒检查为现金+所有持仓成本=初始本金+已结算盈亏。已卖出持仓的历史风险不能计入当前估值；批次摘要不能被当成一笔交易意向授权。依赖单仓属性的调用先经兼容 helper 读取，维持类型检查通过。
- [x] **Step 4: 验证。** 运行本任务测试和 `npm run typecheck`，全部通过。
- [x] **Step 5: Commit。** `feat: define multi-position accounts and batch trading results`。

### Task 2: 数据库迁移、同合约去重与多仓事务

**Files:** Create `src/server/funded/multiPositionMigration.ts`, `tests/multiPositionMigration.test.ts`, `tests/multiPositionStore.test.ts`; modify `src/server/funded/schema.ts`, `src/server/funded/tradingStore.ts`, `src/server/funded/ledger.ts`, `src/server/funded/preflight.ts`, `src/server/trading/repository.ts`, `src/server/storage/paperAccountStore.ts`, `src/server/storage/paperExitStore.ts`, `src/server/trading/amounts.ts`, `src/shared/paperTradingValidation.ts`。

**Interfaces:** 消费 Task 1 账户与 entry helpers；产出 `migrateMultiPosition(db: DatabaseSync): void` 以及多仓 repository。`savePreview(run,quote,now)` 按 quote.tokenId 定位 intent；`fill(planId,now,completedRun?)` 按计划 tokenId 核验批次中的独立提案。

- [x] **Step 1: 写失败测试。** 1000U 账户、系数0.6、流动性充足时，A/B 顺序扣款分别30U、29.10U，剩余940.90U；重复同一计划返回原成交，另一计划买已持有A被拒绝且余额不变。同名不同合约可以分别持有。并发使用过期账户版本不能超扣。篡改持仓成本或漏掉任何一笔事件时对账失败。
- [x] **Step 2: 运行红测。** `node --experimental-strip-types --test tests/multiPositionStore.test.ts tests/multiPositionMigration.test.ts`；预期单仓约束阻止B或缺少迁移接口。
- [x] **Step 3: 实现存储与迁移。** 在事务内以 `(task_id,json_extract(payload,'$.tokenId')) WHERE state='open'` 建立同合约唯一索引，旧虚拟库使用对应 tokenId 索引。启动 schema 不得再创建旧单仓索引。迁移前检查资金守恒、持仓与事件匹配；仅首次迁移文件数据库时，用参数化 SQLite `VACUUM INTO ?` 在同数据目录下的 backups 子目录生成一致备份，目录0700、备份文件0600；内存测试库不备份，备份失败则不改schema。备份在迁移事务之前、现有服务停止后执行，不复制裸文件。用迁移版本记录保证重复运行幂等。新增 `funded_position_risk(task_id,position_id,payload)` 和对应旧虚拟库逐仓风险表。逐仓风险从历史 assessment.positionId 归属恢复，无归属记录不伪造报价。对账汇总所有成本，仍验证所有买卖、结算与钱包事件。新增买入检查同合约，不再因存在其他合约持仓拒绝。不同用户/任务不能共享查询结果。
- [x] **Step 4: 验证。** 新迁移测试包含一笔实际形状的既有持仓、重复启动、迁移失败回滚、现有索引替换后多仓再次启动；运行本任务测试及 `tests/fundedLedger.test.ts tests/fundedRecovery.test.ts tests/fundedReviewRegressions.test.ts tests/paperAccountStore.test.ts` 与类型检查，全部通过。
- [x] **Step 5: Commit。** `feat: persist deduplicated positions with atomic multi-position accounting`。

### Task 3: 逐仓风险、手动卖出与全部停止结算

**Files:** Create `tests/multiPositionRisk.test.ts`, `tests/multiPositionControls.test.ts`; modify `src/server/trading/riskMonitor.ts`, `src/server/storage/paperExitStore.ts`, `src/server/funded/tradingStore.ts`, `src/server/funded/strategyStore.ts`, `src/server/funded/multiPositionMigration.ts`, `src/server/strategy/runtime.ts`, `src/server/strategy/service.ts`, `src/server/api/strategy.ts`, `src/shared/fundedStrategy.ts`, `src/shared/fundedValidation.ts`。

**Interfaces:** 消费 `exits.listContexts()` 和逐仓风险；新增 `FundedStrategyStore.pendingSells(owner,taskId): string[]`。`requestControl(...,'sell',...,positionId)` 写独立持久队列，`completeSell(taskId,positionId,now)` 只完成该目标请求。`pendingSellPositionIds` 通过现有详情 API 输出。

- [x] **Step 1: 写失败测试。** A止盈、B持有、C网络失败时，仅A卖出，B有效风险保留、C独立报错。手动卖B不停止扫描或卖C。卖出A后重买A，旧positionId请求不能关闭新A。两仓停止时只平掉一仓不得释放余额；重试全部平仓后仅一次返还。用户B不能提交用户A的持仓请求。
- [x] **Step 2: 运行红测。** `node --experimental-strip-types --test tests/multiPositionRisk.test.ts tests/multiPositionControls.test.ts`；预期单仓 context/全局 sell 逻辑失败。
- [x] **Step 3: 实现逐仓操作。** 每轮风险循环取得上下文列表，逐仓请求报价，返回后重新核对 positionId、tokenId、poolAddress，再评估/成交；一仓失败继续处理其他仓，取消/鉴权/限流不制造后续有效估值。使用现有全局GMGN队列，不并发打接口、不重叠风险周期。risk记录及手动退出标记按仓隔离；停止标记覆盖新增买入，且结算同时要求持仓为空及账本成本为零。迁移历史 control=sell 为对应仓的待处理请求，control=stop继续全部退出。
- [x] **Step 4: 验证。** 新测试及 `tests/paperRiskMonitor.test.ts tests/fundedStrategyApi.test.ts tests/fundedRuntime.test.ts tests/fundedReviewRegressions.test.ts`，覆盖请求超时期间持仓已变化、重复请求、重启恢复队列；全部通过。
- [x] **Step 5: Commit。** `feat: monitor and exit each position independently`。

### Task 4: 全候选独立判断与顺序批量买入

**Files:** Create `src/server/trading/batchEntryWorkflow.ts`, `tests/batchTrading.test.ts`; modify `src/server/observation/decisionWorkflow.ts`, `src/server/observation/runner.ts`, `src/server/trading/entryWorkflow.ts`, `src/server/trading/riskMonitor.ts`, `src/server/trading/amounts.ts`, `src/server/storage/observationStore.ts`, `src/server/strategy/runtime.ts`, `src/shared/batchTrading.ts`, `src/shared/paperTradingValidation.ts`。

**Interfaces:** `decideBatch(run, options & {heldTokenIds: ReadonlySet<string>}): Promise<CandidateTradingResult[]>`；`PaperEntryWorkflow.prepare(run,signal,tokenId?)` 与 `PaperRiskMonitor.enter(run,signal,tokenId?)` 使用 entry helpers；`BatchEntryWorkflow.execute(run:ObservationRun,signal:AbortSignal):Promise<void>` 消费已保存、分析完成的批次，逐项更新 candidateResults 并保存。

- [x] **Step 1: 写失败测试。** 一轮A/B/C中A/B符合则两笔成交；下轮A/B/D跳过A/B，仅买D；已持有合约不调用CHIEF。每个未持有候选独立调用 picker.pick([candidate])，C的业务拒绝不阻止B。第一笔成交后余额更新再计算第二笔；低于5U记录原因，不超扣。鉴权限流取消后，余下项目明确标记未处理，之前已成交项目保留。
- [x] **Step 2: 运行红测。** `node --experimental-strip-types --test tests/batchTrading.test.ts`；预期旧流程只输出一笔选择。
- [x] **Step 3: 实现批次流程。** 先完成当轮取证/审查并持久化逐币意向，再顺序执行每笔准备与成交。批次不依赖前一个币竞争胜出；每笔UUID提案独立、fill仍按提案幂等。批次结果保存所有已成交/跳过/拒绝/错误；异常后的部分成交不能被写回成“零成交”。准备和成交都检查数据库当前持仓与任务停止状态，不能只依赖扫描开始时的集合。fill校验通过 entryIntent 定位原计划，不能要求根 decision 为单币proposed，也不能把整轮候选当成一个订单。
- [x] **Step 4: 验证。** 新测试及 `tests/decisionWorkflow.test.ts tests/paperEntryWorkflow.test.ts tests/observationRunner.test.ts tests/fundedTradingStore.test.ts`。加入“报价等待时卖出旧仓/新建同合约仓/请求停止”的竞争场景，确认不会重复买入或停止后买入。
- [x] **Step 5: Commit。** `feat: execute all eligible candidates without duplicate holdings`。

### Task 5: 全部持仓面板、逐仓按钮与批次可视化

**Files:** Modify `src/client/workspace/portfolio.ts`, `src/client/workspace/main.ts`, `src/client/workspace/view.ts`, `src/client/workspace/styles.css`, `src/client/observation/paper.ts`, `src/client/observation/decision.ts`, `src/client/observation/render.ts`, `src/client/i18n/locales/*.ts`; create `tests/multiPositionView.test.ts`; modify `tests/browser/portfolio.ts`, `tests/browser/fundedStrategy.ts`。

**Interfaces:** 消费 `positions[]`、`positionRisks`、`pendingSellPositionIds` 和 `candidateResults`；现有 sellTask(taskId,key,positionId) API 签名不变；账户净值仅使用 Task 1 的共享计算。

- [x] **Step 1: 写失败测试。** 两个同名币都展示各自合约/成本/数量/净盈亏/报价时间，分别绑定正确positionId；只有待处理的卖出按钮禁用。A报价新鲜、B过期时A仍显示有效数值，B和总净值显示待更新，不把B按0计算。切换历史扫描不改变当前全部持仓。批次3买入、2已持有跳过、其余拒绝/失败时计数与明细正确。
- [x] **Step 2: 运行红测。** `node --experimental-strip-types --test tests/multiPositionView.test.ts`；预期当前只展示一仓或净值错误。
- [x] **Step 3: 实现界面。** 桌面可比较的全部持仓列表，手机纵向卡片；保留逐仓卖出、全局停止，合约/币名必须转义。新增文案逐语言补齐，不泄露实现细节。价格过期时保留最后报价时间并标明待更新。交易列表显示全部实际账本事件，不用根paperEntry充当成交依据。
- [x] **Step 4: 验证。** 运行新测试、原portfolio/paper视图测试及 `npm run test:browser`。在现有浏览器测试入口纳入 portfolio/fundedStrategy 多仓用例，验证390px和1440px宽度、无横向溢出、正确的卖出请求及跨身份状态隔离。
- [x] **Step 5: Commit。** `feat: display all holdings and per-position trading controls`。

### Task 6: 恢复、迁移验收与发布说明

**Files:** Create `tests/multiPositionLifecycle.test.ts`, `docs/verification/2026-11-19-multi-position-trading.md`; modify `tests/fundedMigration.test.ts`, `tests/fundedRecovery.test.ts`, `tests/strategyRuntime.test.ts`, `docs/资金策略运行说明.md`, `README.md`。

**Interfaces:** 消费 Task 1～5 的完整流程，不新增产品接口。

- [x] **Step 1: 写失败测试。** SQLite旧单仓夹具迁移后保留所有余额/事件，买入第二币、独立卖出第一币、关闭重开后恢复第二币；恢复未完成批次不得自动重复已成交订单。停止与取价交错时无新增买入，最终返还=剩余现金+各已结算卖出所得。故意损坏账本时迁移整体回滚并拒绝启动。
- [x] **Step 2: 运行红测。** `node --experimental-strip-types --test tests/multiPositionLifecycle.test.ts`，必须先观察未满足的完整流程断言。
- [x] **Step 3: 完成恢复与文档。** 只修复本任务揭示的恢复缺口；记录新旧模式迁移、逐仓队列、批量结果和可见限制。上线前在临时复制/测试库验证迁移，不对正在运行的数据库做schema写入；实际应用由用户停止现有服务并重新启动，在启动迁移前保留SQLite一致备份，不能复制正在写入的裸数据库文件冒充备份。
- [x] **Step 4: 最终验证。** `npm run check`、`npm run test:browser`、`git diff --check`；执行 security-review 和 requesting-code-review，所有实质问题修复后才声明完成。核对设计的10项验收场景、私有配置未入库、迁移未导致现有仓位/余额变化。真实 API只做读取验证，不用强制下单制造成功证据。
- [x] **Step 5: Commit 与交付。** `test: verify multi-position migration and trading lifecycle`；推送当前分支，报告测试证据、提交、需要重启生效及实际运行中尚未验证的限制。不另起后台进程。

## 计划自检

设计的目标、预算、去重、全候选判断、风险、手动卖出、停止返还、历史兼容、手机端与10项验收均已映射到任务。候选结果和账户适配只保留一份新版真相；完整intent和entry helpers贯穿准备、成交和校验，避免批次根决策被当作单币订单。数据库结构、请求队列和界面依赖按Task 1→6依次实现，中间提交不部署到正在运行的服务。

## 执行交接

推荐由当前主执行者直接实施各任务，再进行独立代码与安全复核，避免并行修改共享账本接口。用户已确认计划与直接实施方式，六项任务及独立复核后的集中修正已完成。验证与实施取舍见 `docs/verification/2026-11-19-multi-position-trading.md`。现有运行服务未重启，新规则在停止旧服务并重新启动后生效。
