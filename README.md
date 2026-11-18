# AI 可视化交易

注册、设置模拟本金、启动你的 AI 团队。系统通过 GMGN 读取 Solana 1h 热门代币，由多个角色完成采集、规则初筛、AI 分析、仓位计算与模拟买卖，并将真实任务状态呈现在交易办公室。

## 本地运行

需要 Node.js 24.5.0 或更高版本。

```bash
npm ci
npm run dev
```

打开 `http://127.0.0.1:8000`。 本机使用 `localhost` 打开页面时，会自动跳转到配置的访问地址；登录和资金 API 仍要求严格匹配 Host／Origin。修改代码后，在原服务终端按 `Ctrl+C`，重新执行 `npm run dev`。

- 未登录：产品介绍首页与注册／登录入口。
- 登录后：在工作台设置独立模拟金额，点击开始才启动 Agent。
- 运行中：查看自己的办公室、持仓、决策、成交与净值。
- 停止：禁止新买入，保留持仓退出流程；完成后可开始下一次运行。

首次注册验证成功后直接进入工作台；已有账号选择登录，登录不会自动创建新用户。每位用户的任务、模拟本金和成交记录相互隔离。当前使用模拟 USD，不会真实下单；真实充值和提现尚未开放。

## 模拟账户

买入扣除数据库现金并增加持仓；卖出关闭持仓并将净所得加回现金。成交、持仓与流水在同一事务中更新，重试不重复入账。办公室展示最近 50 条资金流水；余额按完整账本核对。每次运行的本金独立，详见[模拟资金账户说明](docs/模拟资金账户说明.md)。

## 界面语言

顶栏语言图标可切换 20 种常用语言，包含独立的简体与繁体中文；选择保存在当前浏览器。支持手机与阿拉伯语 RTL。AI 分析、币名和历史事件保留原文。使用与开发说明见[界面语言运行说明](docs/界面语言运行说明.md)。

## 配置

将 `.env.example` 复制为 `.env`（已有文件不要覆盖），设置 GMGN 与模型凭证。Google 登录同时需要 `GOOGLE_CLIENT_ID` 与 `GOOGLE_CLIENT_SECRET`，回调地址为 `APP_ORIGIN/api/account/google/callback`。本机默认使用 `http://127.0.0.1:8000`。

百炼配置 `AI_PROVIDER=bailian`、`DASHSCOPE_API_KEY`、`DASHSCOPE_MODEL=qwen3.5-flash`；Jev 配置 `AI_PROVIDER=jev`、`TYPESAFE_API_KEY`。不自动切换模型供应商。实际凭证和本地数据不上传 Git。

用户点击开始即授权该任务的模拟买卖。旧 `PAPER_AUTO_EXECUTION` 标记不控制新版用户策略。扫描间隔仍由 `SCAN_INTERVAL_SECONDS` 设置；关闭网页或退出登录不停止任务。

详细参数、数据文件与运行规则见[用户策略工作台运行说明](docs/用户策略工作台运行说明.md)，Google 与邮箱配置见[账户面板运行说明](docs/账户面板运行说明.md)。

## 代码结构

```text
src/shared/                 身份、策略任务、市场与模拟交易契约和校验
src/server/
  identity/                 邮箱、Google OAuth、站内会话
  strategy/                 用户任务注册、调度、独立运行与恢复
  api/                      鉴权、归属检查、任务及账户接口
  sources/                  GMGN 只读适配、报价与共用请求队列
  judgments/                百炼/Jev 判断、问题集和结果校验
  observation/              策略扫描、取证、规则与 Agent 工作流
  trading/                  仓位计算、模拟执行与风险监控
  storage/                  扫描、模拟账户、成交及风险持久化
src/client/
  landing/                  公开产品首页与静态办公室预览
  workspace/                登录后的金额设置、任务、办公室和历史
  account/                  注册、登录、资产抽屉与会话
  observation/              真实扫描、角色、证据及持仓渲染
  render/                   共用场景与角色组件
  i18n/                     语言字典、偏好、语言面板和显示格式
scripts/build.ts            TypeScript 前后端构建
tests/                      策略、身份、数据源、交易与 HTTP 测试
tests/browser/              隔离 Chrome 端到端回归
```

## 验证

```bash
npm run check
npm run test:browser
```

`check` 包含类型检查、自动测试和构建。浏览器测试使用临时服务和账户，需 Chrome；非 macOS 通过 `CHROME_PATH` 设置路径。真实行情、模型额度与 Google 账号授权不包含在隔离测试中。

设计见[产品方案](docs/AI可视化交易-产品方案.md)、[用户工作台设计](docs/superpowers/specs/2026-11-02-user-strategy-workspace-design.md)和[充值提现设计](docs/用户充值提现系统-产品设计.md)。

## 充值资金驱动的内部结算

新增模式通过 `FUNDED_STRATEGIES_ENABLED=true` 显式启用，默认保留原虚拟模式。它从用户已确认充值的余额划拨本金，买卖只在内部账本执行；停止平仓后，结余和已实现盈亏返还原网络、原币种余额。每次交易手续费 0.3%，滑点 0.5%。

启用前须结束旧活动任务、备份并进行只读检查，配置独立充值地址池。历史虚拟本金和收益不能迁入真实余额。地址导入、配置、恢复与对账步骤见[资金策略运行说明](docs/资金策略运行说明.md)。应用不保存收款私钥，也不自动向链上提交交易或提现。
