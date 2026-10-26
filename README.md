# AI 可视化交易

可以观看后台任务的 AI 交易办公室。默认进入**观察模式**：后台读取 Solana 的 **GeckoTerminal、GMGN、OKX 三份 1h 热门榜**，按链和合约合并候选，保存各平台排名、采集时间、指标快照及筛选结果。示例回放通过独立入口查看，回放中的代币、成交及收益均为虚构数据。

当前完成的是观察模式的基础闭环：三来源适配与独立健康状态、周期扫描、SQLite 持久化、规则检查、只读 API 和页面更新。一家失败时保留其他来源的结果；全部不可用时明确显示失败。Jev 市场判断适配可通过服务端密钥启用；链上安全与社交证据尚未接入，CHIEF 会保留阻断原因。当前不会自动选币、生成拟交易计划或执行订单。

## 本地运行

需要 Node.js 24 或更高版本。在本目录执行：

```bash
npm ci
npm run dev
```

打开 `http://127.0.0.1:8000/` 查看观察模式，打开 `http://127.0.0.1:8000/?mode=replay` 查看示例回放。修改源码后，在运行服务的终端按 `Ctrl+C`，再执行 `npm run dev`。

服务启动即扫描一轮，之后默认每轮结束后等待 15 分钟再扫描。关闭网页不会停止后台；退出 Node 进程或电脑休眠会影响运行。详情及配置见 [观察模式运行说明](docs/观察模式运行说明.md)。

需要配置时将 `.env.example` 复制为 `.env`。GMGN 读取 `GMGN_API_KEY`；OKX 读取 `OKX_API_KEY`、`OKX_SECRET_KEY`、`OKX_PASSPHRASE`；Jev 读取 `TYPESAFE_API_KEY`。未配置的来源单独显示“尚未连接”，不会妨碍其他来源采集。实际凭证不上传 Git，也不要发送到聊天。当前本机 GeckoTerminal 请求仍失败，GMGN 和 OKX 凭证未配置，尚未完成有效凭证下的实取验证。

## 代码结构

```text
src/
  shared/             观察记录、响应校验、角色和回放账户计算
  server/
    api/              只读观察记录与回放数据接口
    sources/          三份 1h 热门榜适配、归一化、聚合和请求限制
    judgments/        可选 Jev 市场判断与数值验证
    observation/      版本化阈值、规则、串行周期扫描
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
