import type { RoleDefinition, RoleId } from './types.ts';

export const roles: RoleDefinition[] = [
  { id: 'CHIEF', name: '总决策', color: 'pink', icon: '◆', description: '从通过审查的候选中选出最多一个，也可以决定本轮不交易。' },
  { id: 'SCAN', name: '机会扫描', color: 'blue', icon: '◉', description: '按年龄、流动性和交易量等基础门槛形成候选短名单。' },
  { id: 'VET', name: '代币审查', color: 'white', icon: '✦', description: '检查代币可交易性、持币结构及合约风险。' },
  { id: 'SOCIAL', name: '社交审查', color: 'coral', icon: '✳', description: '核对项目账号及社交证据是否可信。' },
  { id: 'SIZE', name: '仓位计算', color: 'blue', icon: '◈', description: '按资金、流动性和费用计算本轮允许投入的金额。' },
  { id: 'FILLS', name: '模拟成交', color: 'green', icon: '●', description: '核算费用与滑点，记录模拟订单和成交状态。' },
  { id: 'RISK', name: '退出监控', color: 'yellow', icon: '⬡', description: '成交后监控唯一持仓，规则触发时卖出并释放仓位。' },
  { id: 'CRAWLER', name: '数据采集', color: 'purple', icon: '▤', description: '收集新池、价格、成交量与链上数据，交给扫描员处理。' },
];

export const workstationOrder: RoleId[] = ['CRAWLER', 'SCAN', 'VET', 'SOCIAL', 'CHIEF', 'SIZE', 'FILLS', 'RISK'];
