import type { ModelAssessment } from '../../shared/modelAssessment.ts';
import type { CandidateObservation, ObservationRun } from '../../shared/observation.ts';
import { AI_LIMITS } from '../../shared/aiPolicy.ts';
import { escapeHtml } from '../render/html.ts';
const row = (label: string, value: unknown) => `<div class="evidence-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`;

export function assessmentMarkup(assessment?: ModelAssessment): string {
  if (!assessment) return '';
  const u = assessment.usage;
  return row('评分口径', '百炼千问模型估计，非校准概率；实验阈值尚未验证')
    + row('提示词版本', assessment.promptVersion)
    + row('本次 Token 用量', `输入 ${u.inputTokens} / 输出 ${u.outputTokens} / 合计 ${u.totalTokens}`);
}
export function runUsageMarkup(run: ObservationRun): string {
  const assessments = [...run.candidates.flatMap((c) => [c.judgment?.assessment, c.chainJudgment?.assessment]), run.decision.judgment?.assessment]
    .filter((a): a is ModelAssessment => a !== undefined);
  if (!assessments.length) return '';
  const total = assessments.reduce((sum, a) => sum + a.usage.totalTokens, 0);
  return row('本轮已保存判断 Token 合计', total) + row('用量范围', '仅含成功并保存的判断；失败请求是否计费请查百炼账单');
}
export function aiReviewMarkup(candidate: CandidateObservation): string {
  const j = candidate.chainJudgment;
  if (!j) return row('Solana 平台风险 AI 审查', '尚无结果；不等于已通过');
  const score = j.assessment ? '评分（模型估计）' : '概率';
  return '<h4>Solana 平台风险 AI 审查</h4>' + assessmentMarkup(j.assessment) + row('模型 / 问题版本', `${j.model} / ${j.questionVersion}`)
    + row('策略版本', j.policyVersion)
    + row(`集中度退出风险${score} / 上限 ${AI_LIMITS.concentrationMax}`, j.answers.concentration_is_exit_risk)
    + row(`人为活动风险${score} / 上限 ${AI_LIMITS.manipulationMax}`, j.answers.manipulated_activity_risk)
    + row('阈值结果', j.passed ? '平台风险阈值通过；非独立链上审计' : '未通过平台风险阈值');
}
export function decisionMarkup(run: ObservationRun | null): string {
  if (!run) return '';
  const d = run.decision;
  const filled=run.paperEntry?.status==='filled', preview=run.paperEntry?.status==='preview';
  let html = '<h4>CHIEF 决策</h4>' + row('结果', { blocked: '等待必要审查', no_trade: '本轮不交易', proposed: filled?'拟交易意向已生成；FILLS 已模拟成交':'拟交易意向已生成（未下单）' }[d.status]) + row(filled?'原始意向说明':'原因', d.reason) + runUsageMarkup(run);
  if (d.judgment) {
    const j = d.judgment;
    html += assessmentMarkup(j.assessment) + row('模型 / 问题版本', `${j.model} / ${j.questionVersion}`) + row('策略版本', j.policyVersion)
      + row(`值得交易的判断${j.assessment ? '评分（模型估计）' : '概率'} / 下限 ${AI_LIMITS.worthMin}`, j.answers.worth_trading_at_all)
      + row('相对选择 / 模型信心（非胜率）', `${j.selectedTokenId} / ${j.answers.best_candidate.confidence}`);
  }
  if (d.status === 'proposed') html += row('拟交易候选', d.proposal.tokenId) + row('仓位缩减系数（非金额）', d.proposal.sizeFactor)
    + row(filled?'原始意向限制':'资料限制', d.proposal.limitations.join('；')) + row('执行状态', filled?'已模拟买入；后续持仓与退出见当前账户及成交记录':preview?'已计算仓位，尚未成交':'未计算金额、未提交订单、未产生收益');
  if (d.judgment) html += `<details class="raw-evidence"><summary>查看 CHIEF 判断输入与答案</summary><pre>${escapeHtml(JSON.stringify(d, null, 2))}</pre></details>`;
  return html;
}
