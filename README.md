# AI 可视化交易

可以观看后台任务的 AI 交易办公室。默认进入**观察模式**：后台只读取 **GMGN Solana 1h 热门榜**，取成交量排序前 20 项；对基础初筛后的最多 3 个候选补取详情、安全及池信息，保存证据和筛选结果。CHIEF 形成意向后，SIZE 读取新报价计算仓位和费用，并保存未成交计划；页面展示独立持久化模拟账户，自动成交在退出监控完成前关闭。示例回放通过独立入口查看，其中代币、成交及收益均为虚构数据。

当前已完成 GMGN 单来源、共用请求队列、两阶段筛选、SQLite 持久化、只读 API 与页面证据展示。支持百炼千问与 Jev 的市场判断、平台风险判断和 CHIEF 单币选择；配置模型凭证后可生成拟交易意向或明确不交易。当前不计算订单金额、不下单、不产生收益；平台风险判断不等于独立链上审计。旧三来源记录仍可读取，后台不再请求 OKX、GeckoTerminal。

## 本地运行

需要 Node.js 24.5.0 或更高版本。在本目录执行：

```bash
npm ci
npm run dev
```

打开 `http://127.0.0.1:8000/` 查看观察模式，打开 `http://127.0.0.1:8000/?mode=replay` 查看示例回放。修改源码后，在运行服务的终端按 `Ctrl+C`，再执行 `npm run dev`。

服务启动即扫描一轮，之后默认每轮结束后等待 15 分钟再扫描。关闭网页不会停止后台；退出 Node 进程或电脑休眠会影响运行。详情及配置见 [观察模式运行说明](docs/观察模式运行说明.md)。

需要配置时将 `.env.example` 复制为 `.env`（已有文件请勿覆盖），填写 `GMGN_API_KEY`。百炼使用 `AI_PROVIDER=bailian`、`DASHSCOPE_API_KEY`、`DASHSCOPE_MODEL=qwen3.5-flash`；Jev 使用 `AI_PROVIDER=jev`、`TYPESAFE_API_KEY`。不自动重试或切换供应商，实际凭证不上传 Git。

千问关闭思考并返回 JSON，页面展示每次输入、输出与总 Token 用量。分数标记为模型估计，采用独立实验策略 `observation-qwen-v1`，不是已校准概率或胜率。旧 Jev 记录不改写。真实联调的结果和限制见运行说明。

## 代码结构

```text
src/
  shared/             观察记录、响应校验、角色和回放账户计算
  server/
    api/              只读观察记录与回放数据接口
    sources/          GMGN 热门榜、详情/安全/池适配与共用请求队列
    judgments/        百炼与 Jev 客户端、三组审查、提示词及答案校验
    observation/      版本化阈值、两阶段筛选、取证与周期扫描
    storage/          SQLite 运行记录与进程占用保护
    scenarios/        独立的示例回放数据
    config.ts         环境配置与范围校验
    lifecycle.ts      停止扫描、关闭服务及数据库
    index.ts          HTTP 服务、静态资源与启动入口
  client/
    observation/      观察页面、历史选择、轮询及详情
    data/             回放数据读取
    render/           共用工位组件及回放渲染
    replay.ts         示例回放状态与交互
    main.ts           模式入口
    styles.css        页面样式
scripts/build.ts      前后端构建
tests/                数据源、规则、判断、存储、调度与接口测试
data/office.sqlite    本机运行记录，不上传 Git
```

运行 `npm run check` 可完成类型检查、测试和构建。构建结果位于 `dist/`，源代码均为 TypeScript。后续目标见 [产品方案](docs/AI可视化交易-产品方案.md)，参考产品的流程与下一阶段验收见 [参考产品对齐方案](docs/参考产品对齐方案.md)。
