import type {ObservationEvent} from '../../shared/observation.ts';
import {PAPER_ENTRY_POLICY} from '../../shared/paperPolicy.ts';
import type { PaperAccountSnapshot, PaperEntryResult } from '../../shared/paperTrading.ts';
import { escapeHtml } from '../render/html.ts';

const dollars = (micros: number): string => `$${(micros / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 })}`;
const rows = (values: [string, string][]): string => values.map(([label, value]) => `<div class="evidence-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('');
const quantity = (atoms: string): string => {
  const digits = atoms.padStart(19, '0');
  return `${digits.slice(0, -18)}.${digits.slice(-18)}`.replace(/\.?0+$/, '');
};

export function paperAccountMarkup(account: PaperAccountSnapshot, historical: boolean, now=Date.now()): string {
  if (historical) return '<div class="empty-copy">历史扫描仅展示当时保存的仓位计划，不提供历史账户余额。</div>';
  const risk=account.risk,assessment=risk?.assessment;
  const fresh=Boolean(account.position && assessment?.positionId===account.position.id && ['holding','signal'].includes(risk!.status) && now>=Date.parse(assessment!.quote.fetchedAt) && now-Date.parse(assessment!.quote.fetchedAt)<=PAPER_ENTRY_POLICY.quoteAgeMs);
  return rows([
    ['账户类型', '模拟账户 · USD'], ['初始本金', dollars(account.initialCashMicros)],
    ['当前可用现金', dollars(account.cashMicros)], ['持仓成本（含买入费用）', dollars(account.position?.costMicros ?? 0)],
    ['当前持仓', account.position ? `${account.position.symbol} · ${quantity(account.position.quantityAtoms)}` : '空仓'],
    ['最近模拟买入 / 卖出', `${account.fills.length} / ${account.sales?.length??0} 笔`],
    ['自动模拟成交', account.autoExecution?'已开启（仅模拟资金）':'关闭（仅观察与仓位预览）'],
    ['已实现净盈亏（累计）', dollars(account.realizedPnlMicros??0)],
    ['退出规则', '净亏损 10% 止损 / 净盈利 20% 止盈 / 持仓 60 分钟退出'],
    ['RISK 状态', risk ? `${riskLabel(risk.status)}${assessment&&risk.status!=='error'?` · ${exitLabel(assessment.reason)}`:''}${risk.code?` · ${risk.code}`:''}`:'等待首次持仓检查'],
    ['最近检查时间', risk?.checkedAt??'—'],
    ...(fresh?[
      ['预计净退出价值',dollars(assessment!.creditMicros)], ['未实现净盈亏（含双边费用与滑点）',dollars(assessment!.pnlMicros)],
      ['估值报价时间',assessment!.quote.fetchedAt],
    ] as [string,string][] : [
      ['持仓估值',account.position?'估值不可用：等待有效报价；过期或失败记录不代表当前价格':'空仓，无未实现盈亏'],
      ...(account.position && assessment?.positionId===account.position.id ? [
        ['上次报价时间（历史）',assessment.quote.fetchedAt],
        ['上次参考价格（历史）',`$${(Number(assessment.quote.pricePicoUsd)/1e12).toLocaleString('en-US',{maximumSignificantDigits:12})}`],
        ['上次净退出估值（历史）',dollars(assessment.creditMicros)],
        ['历史记录说明','仅供核对，不代表当前可卖出价值或实时盈亏'],
      ] : []),
    ] as [string,string][]),
  ]);
}

export function paperEntryMarkup(result?: PaperEntryResult): string {
  if (!result) return '';
  if (result.status === 'blocked') return rows([['SIZE 仓位计划', result.reason], ['状态代码', result.code]]);
  const p = result.plan;
  if(result.status==='filled')return `<section class="paper-preview"><h3>FILLS · 已模拟成交</h3>${rows([['代币',p.symbol],['成交时间',result.fill.createdAt],['现金支出（含费）',dollars(result.fill.debitMicros)],['手续费',dollars(result.fill.feeMicros)],['成交数量',quantity(result.fill.quantityAtoms)],['状态',result.reason]])}</section>`;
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

export const exitLabel=(reason:string):string=>({hold:'继续持有',stop_loss:'止损',take_profit:'止盈',max_hold:'最长持仓时间',manual_stop:'用户停止运行'}[reason]??reason);
const riskLabel=(status:string):string=>({flat:'空仓待命',holding:'持仓监控',signal:'退出条件触发（未卖出）',sold:'已模拟卖出',blocked:'等待检查',error:'检查失败'}[status]??status);
export function paperOrdersMarkup(account:PaperAccountSnapshot|undefined,historical:boolean):string {
 if(historical)return '<div class="order-empty">历史扫描不展示当前账户成交。</div>';
 if(!account)return '<div class="order-empty">等待模拟账户数据。</div>';
 const entries=[...account.fills.map(f=>({time:f.createdAt,id:f.id,markup:`<div class="order-row"><span>${escapeHtml(f.createdAt)} · 模拟买入 ${escapeHtml(f.symbol)}</span><strong>支出 ${dollars(f.debitMicros)} · 费 ${dollars(f.feeMicros)}</strong></div>`})),
  ...(account.sales??[]).map(s=>({time:s.createdAt,id:s.id,markup:`<div class="order-row sell"><span>${escapeHtml(s.createdAt)} · 模拟卖出 ${escapeHtml(s.symbol)} · ${exitLabel(s.reason)}</span><strong>净收入 ${dollars(s.creditMicros)} · 费 ${dollars(s.feeMicros)} · 净盈亏 ${dollars(s.pnlMicros)}</strong></div>`}))];
 return entries.sort((a,b)=>b.time.localeCompare(a.time)||b.id.localeCompare(a.id)).map(e=>e.markup).join('')||'<div class="order-empty">尚无模拟成交；仅在开关开启且审查通过后自动交易。</div>';
}
export function paperRiskRoleState(account:PaperAccountSnapshot|undefined) {
 if(!account?.risk)return null;
 const risk=account.risk,label=riskLabel(risk.status),title=`${label}${risk.assessment&&risk.status!=='error'?` · ${exitLabel(risk.assessment.reason)}`:''}`;
 const event:ObservationEvent={id:'current-paper-risk',time:risk.checkedAt,role:'RISK',status:risk.status==='error'?'error':risk.status==='blocked'||risk.status==='signal'?'blocked':'completed',title,description:`${risk.code??'持仓检查已保存'} · 每 30 秒检查；行情不可用时不制造成交。`};
 return {label,active:false,title,event};
}
