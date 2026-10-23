# AI 可视化交易

交易办公室的第一阶段 Web 应用。当前提供一段**虚构的示例数据回放**：发现两个代币、拒绝一个、选择另一个、计算仓位、模拟买入并模拟卖出。页面中的代币、行情、判断和收益均为示例数据；系统尚未连接真实市场、钱包或交易账户。

## 本地运行

需要 Node.js 24 或更高版本。在本目录执行：

```bash
npm install
npm run dev
```

打开 `http://127.0.0.1:8000/`。修改 TypeScript 源码后，重新执行 `npm run build` 并重启服务。可用播放、暂停、前后步进、速度切换和进度条查看流程；点击角色或代币查看详情。

## 代码结构

```text
src/
  shared/             前后端共用的类型、角色与账户回放计算
  server/
    api/              只读情景数据接口
    scenarios/        当前示例数据；后续可替换为真实数据源
    index.ts          HTTP 服务与静态资源入口
  client/
    data/             从服务端读取情景
    render/           图表、角色、候选、流水和总览渲染
    main.ts           播放状态与页面事件
    styles.css        页面样式
scripts/build.ts      前后端构建
tests/                回放与 HTTP 接口测试
```

运行 `npm run check` 可完成类型检查、测试和构建。构建结果位于 `dist/`，源代码均为 TypeScript。后续目标见 [产品方案](docs/AI可视化交易-产品方案.md)，参考产品的流程与下一阶段验收见 [参考产品对齐方案](docs/参考产品对齐方案.md)。
