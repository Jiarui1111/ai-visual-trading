import type { PaperAccountSnapshot, PaperEntryResult } from '../../shared/paperTrading.ts';
import { escapeHtml } from '../render/html.ts';

const dollars = (micros: number): string => `$${(micros / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 })}`;
const rows = (values: [string, string][]): string => values.map(([label, value]) => `<div class="evidence-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('');
const quantity = (atoms: string): string => {
  const digits = atoms.padStart(19, '0');
  return `${digits.slice(0, -18)}.${digits.slice(-18)}`.replace(/\.?0+$/, '');
};

export function paperAccountMarkup(account: PaperAccountSnapshot, historical: boolean): string {
  if (historical) return '<div class="empty-copy">历史扫描仅展示当时保存的仓位计划，不提供历史账户余额。</div>';
  return rows([
    ['账户类型', '模拟账户 · USD'], ['初始本金', dollars(account.initialCashMicros)],
    ['当前可用现金', dollars(account.cashMicros)], ['持仓成本（含买入费用）', dollars(account.position?.costMicros ?? 0)],
    ['当前持仓', account.position ? `${account.position.symbol} · ${quantity(account.position.quantityAtoms)}` : '空仓'],
    ['已记录模拟成交', `${account.fills.length} 笔`],
    ['自动成交', '关闭 · 等待退出监控完成'], ['收益与估值', '尚未接入持仓估值，不显示收益'],
  ]);
}

export function paperEntryMarkup(result?: PaperEntryResult): string {
  if (!result) return '';
  if (result.status === 'blocked') return rows([['SIZE 仓位计划', result.reason], ['状态代码', result.code]]);
  const p = result.plan;
  return `<section class="paper-preview"><h3>SIZE · 买入计划（未成交）</h3>${rows([
    ['代币', p.symbol], ['策略版本', p.policyVersion], ['计划状态', result.reason],
    ['现金预算上限', '可用现金 5% × 意向系数；另受流动性上限约束'],
    ['本次意向系数', String(p.sizeFactor)], ['含费用预算', dollars(p.budgetMicros)],
    ['预计买入金额', dollars(p.notionalMicros)], ['手续费 0.3%', dollars(p.feeMicros)],
    ['预计现金支出', dollars(p.debitMicros)], ['买入滑点', '0.5%（已计入执行价）'],
    ['预计代币数量', quantity(p.quantityAtoms)], ['报价采集时间', p.quote.fetchedAt],
    ['记录说明', '保存的计划只代表计算时状态；不代表当前可执行价格或成交'],
  ])}</section>`;
}
