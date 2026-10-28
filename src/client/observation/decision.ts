import type { CandidateObservation, ObservationRun } from '../../shared/observation.ts';
import { AI_LIMITS } from '../../shared/aiPolicy.ts';
import { escapeHtml } from '../render/html.ts';
const row = (label: string, value: unknown) => `<div class="evidence-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`;

export function aiReviewMarkup(candidate: CandidateObservation): string {
  const j = candidate.chainJudgment;
  if (!j) return row('Solana 平台风险 AI 审查', '尚无结果；不等于已通过');
  return '<h4>Solana 平台风险 AI 审查</h4>' + row('模型 / 问题版本', `${j.model} / ${j.questionVersion}`)
    + row('策略版本', j.policyVersion)
    + row(`集中度退出风险概率 / 上限 ${AI_LIMITS.concentrationMax}`, j.answers.concentration_is_exit_risk)
    + row(`人为活动风险概率 / 上限 ${AI_LIMITS.manipulationMax}`, j.answers.manipulated_activity_risk)
    + row('阈值结果', j.passed ? '平台风险阈值通过；非独立链上审计' : '未通过平台风险阈值');
}
export function decisionMarkup(run: ObservationRun | null): string {
  if (!run) return '';
  const d = run.decision;
  let html = '<h4>CHIEF 决策</h4>' + row('结果', { blocked: '等待必要审查', no_trade: '本轮不交易', proposed: '拟交易意向已生成（未下单）' }[d.status]) + row('原因', d.reason);
  if (d.judgment) {
    const j = d.judgment;
    html += row('模型 / 问题版本', `${j.model} / ${j.questionVersion}`) + row('策略版本', j.policyVersion)
      + row(`值得交易的判断概率 / 下限 ${AI_LIMITS.worthMin}`, j.answers.worth_trading_at_all)
      + row('相对选择 / 模型信心（非胜率）', `${j.selectedTokenId} / ${j.answers.best_candidate.confidence}`);
  }
  if (d.status === 'proposed') html += row('拟交易候选', d.proposal.tokenId) + row('仓位缩减系数（非金额）', d.proposal.sizeFactor)
    + row('资料限制', d.proposal.limitations.join('；')) + row('执行状态', '未计算金额、未提交订单、未产生收益');
  if (d.judgment) html += `<details class="raw-evidence"><summary>查看 CHIEF 判断输入与答案</summary><pre>${escapeHtml(JSON.stringify(d, null, 2))}</pre></details>`;
  return html;
}
