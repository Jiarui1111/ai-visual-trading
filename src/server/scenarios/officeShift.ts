import type { ScenarioRecord } from '../../shared/types.ts';

export const officeShift: ScenarioRecord = {
  id: 'office-shift',
  kind: 'sample_replay',
  label: '示例数据回放',
  market: { symbol: 'LUMA', chain: 'Solana' },
  openingBalance: 1000,
  events: [
    { time: '09:00', phase: '待命', role: null, title: '交易办公室开始值班', description: '模拟本金 $1,000。等待下一轮新池扫描。', price: 0.42 },
    { time: '09:15', phase: '发现', role: 'CRAWLER', title: '发现 2 个新交易池', description: '采集价格、流动性、成交量和链上基础资料，交给扫描员。', price: 0.44,
      candidates: [
        { symbol: 'LUMA', chain: 'Solana', address: 'EXAMPLE-SOL-LUMA-001', status: '观察', reason: '待审查' },
        { symbol: 'DUST', chain: 'Solana', address: 'EXAMPLE-SOL-DUST-002', status: '观察', reason: '待初筛' },
      ] },
    { time: '09:16', phase: '初筛', role: 'SCAN', title: 'DUST 未通过基础门槛', description: 'DUST 流动性 $4,100，低于本场景的 $12,000 门槛；保留拒绝记录。', price: 0.43,
      candidateUpdate: { symbol: 'DUST', status: '拒绝', reason: '流动性低于最低门槛' }, evidence: { 'DUST 流动性': '$4,100 / 门槛 $12,000', 'LUMA 流动性': '$42,600 / 通过' } },
    { time: '09:18', phase: '代币审查', role: 'VET', title: 'LUMA 通过代币审查', description: '流动性与持币分布达到场景阈值；合约权限检查未发现阻断项。', price: 0.46,
      candidateUpdate: { symbol: 'LUMA', status: '审查中', reason: '代币基础检查通过' }, evidence: { '持币集中度': '前十地址 34% / 通过', '代币权限': '场景检查通过' } },
    { time: '09:20', phase: '信息审查', role: 'SOCIAL', title: '项目账号关联已核对', description: '社交审查员核对项目账号和近期讨论；当前情景未触发拒绝条件。', price: 0.47,
      evidence: { '项目账号': '场景核对通过', '讨论质量': '通过' } },
    { time: '09:22', phase: '选择', role: 'CHIEF', title: 'CHIEF 选择 LUMA', description: '综合通过项后，本轮仅选择 LUMA；DUST 继续留在拒绝名单。', price: 0.49,
      candidateUpdate: { symbol: 'LUMA', status: '入选', reason: '本轮唯一入选候选' }, decision: '买入 LUMA · 本轮最多一笔' },
    { time: '09:23', phase: '算仓', role: 'SIZE', title: 'SIZE 给出 $50 仓位', description: '按可用资金、单笔限额、流动性和场景费用计算，计划买入 100 枚。', price: 0.5,
      evidence: { '计划投入': '$50.00', '账户占比': '5.0%', '模拟手续费': '$0.15' } },
    { time: '09:24', phase: '买入', role: 'FILLS', title: 'FILLS 模拟买入已成交', description: '100 枚 LUMA 以 $0.500 成交，费用 $0.15；实际扣款 $50.15。', price: 0.5,
      buy: { symbol: 'LUMA', quantity: 100, price: 0.5, fee: 0.15 } },
    { time: '09:29', phase: '持仓监控', role: 'RISK', title: 'RISK 监控唯一持仓', description: '当前持有 LUMA，暂停新币扫描；持续检查退出条件。', price: 0.53,
      evidence: { '持仓状态': '100 枚 LUMA', '扫描状态': '暂停，等待退出' } },
    { time: '09:34', phase: '卖出', role: 'RISK', title: '成交量衰减，触发模拟退出', description: 'RISK 发起卖出；FILLS 以 $0.565 卖出 100 枚，费用 $0.17，仓位释放。', price: 0.565,
      sell: { symbol: 'LUMA', quantity: 100, price: 0.565, fee: 0.17 }, evidence: { '退出原因': '成交量衰减规则触发', '扫描状态': '恢复' } },
    { time: '09:45', phase: '复盘', role: 'CHIEF', title: '本轮交易完成', description: '账户余额 $1,006.18；扣除买卖费用后，已实现收益 $6.18。准备下一轮扫描。', price: 0.56 },
  ],
};
