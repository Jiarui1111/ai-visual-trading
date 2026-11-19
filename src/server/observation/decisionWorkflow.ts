import { aiEvidenceIssues } from '../../shared/aiEvidence.ts';
import { randomUUID } from 'node:crypto';
import type { ObservationDecision } from '../../shared/aiDecision.ts';
import type { ObservationEvent, ObservationRun } from '../../shared/observation.ts';
import type { MarketJudge } from '../judgments/marketJudge.ts';
import type { ChainJudge } from '../judgments/chainJudge.ts';
import type { CandidatePicker } from '../judgments/candidatePicker.ts';
import { eligibleForAi, proposalSizeFactor } from '../judgments/candidateState.ts';
import type { Logger } from '../logging/logger.ts';
import { UpstreamError } from '../sources/http.ts';

export type EventWriter = (role: ObservationEvent['role'], status: ObservationEvent['status'], title: string, description: string, candidateId?: string) => void;
interface Options {
  judge: MarketJudge; chainJudge?: ChainJudge; picker?: CandidatePicker;
  signal: AbortSignal; now: () => number; event: EventWriter; logger: Logger;
}
const blocked = (reason: string): ObservationDecision => ({ status: 'blocked', reason });
const noTrade = (reason: string): ObservationDecision => ({ status: 'no_trade', reason });
const checkAbort = (signal: AbortSignal) => { if (signal.aborted) throw new UpstreamError('cancelled'); };
const evidenceIssueLabels: Record<string, string> = {
  evidence_identity_or_schema: '取证身份或结构不匹配', invalid_review_time: '审查时间无效',
  authorities_not_renounced: '铸币或冻结权限未确认放弃', holder_concentration_missing: '缺少有效前十持仓比例',
  price_missing: '缺少有效价格', market_thresholds_not_met: '市场指标未达到门槛',
  price_change_1h_missing: '缺少有效 1h 涨跌幅', evidence_not_ready: '取证请求未完成',
  evidence_stale_or_future: '证据已过期或时间在未来', activity_signals_missing: '缺少可用活动风险指标',
};

export async function decideObservation(run: ObservationRun, options: Options): Promise<ObservationDecision> {
  const { judge, chainJudge, picker, signal, now, event, logger } = options;
  if (!run.sources?.every((source) => source.state === 'ready')) return blocked('部分热门榜不可用；本轮来源不完整，暂停 AI 选币');
  if (!run.candidates.length) return noTrade('GMGN 热门榜未返回可观察的候选');
  if (run.candidates.every((candidate) => candidate.status === 'rejected')) return noTrade('已获取的热门候选均未通过当前观察检查');
  const eligible = run.candidates.filter((candidate) => candidate.status === 'awaiting_review');
  if (!eligible.length) return blocked('本轮没有具备完整初筛资料的候选，等待后续扫描');
  event('SOCIAL', 'blocked', '社交内容未核验', '仅有项目链接，未读取帖子与账号历史；拟交易意向保留资料缺口并降低仓位系数。');
  if (!judge.configured || !chainJudge?.configured || !picker?.configured) {
    event('VET', 'blocked', 'AI 审查尚未配置完整', '按 AI_PROVIDER 配置 DASHSCOPE_API_KEY 或 TYPESAFE_API_KEY；市场、平台风险与 CHIEF 共用所选模型。');
    return blocked('AI 审查或选币服务未配置；本轮不选币、不生成拟交易意向');
  }
  try {
    for (const candidate of eligible) {
      checkAbort(signal);
      const evidenceIssues = aiEvidenceIssues(candidate, now());
      if (evidenceIssues.length) {
        candidate.status = 'incomplete'; candidate.reason = `AI 证据检查未通过：${evidenceIssues.map((code) => evidenceIssueLabels[code] ?? code).join('；')}`;
        event('VET', 'blocked', `${candidate.token.symbol} · 无法完成 AI 审查`, `${candidate.reason} · ${evidenceIssues.join(', ')}`, candidate.token.id);
        continue;
      }
      event('VET', 'running', `${candidate.token.symbol} · 正在进行市场判断`, '固定市场问题与阈值；不将模型概率当作收益率。', candidate.token.id);
      candidate.judgment = await judge.evaluate(candidate.token, signal);
      checkAbort(signal);
      if (!candidate.judgment.passed) {
        candidate.status = 'rejected'; candidate.reason = 'AI 市场判断未通过观察阈值';
        event('VET', 'blocked', `${candidate.token.symbol} · 市场审查未通过`, candidate.reason, candidate.token.id);
        continue;
      }
      event('VET', 'running', `${candidate.token.symbol} · 市场判断通过，正在审查平台风险`, '只判断 GMGN 已提供的集中度与活动信号；不宣称独立链上审计完成。', candidate.token.id);
      candidate.chainJudgment = await chainJudge.evaluate(candidate, signal);
      checkAbort(signal);
      candidate.status = candidate.chainJudgment.passed ? 'review_passed' : 'rejected';
      candidate.reason = candidate.chainJudgment.passed ? '市场与平台风险 AI 审查通过；社交内容未核验' : 'Solana 平台风险判断未通过观察阈值';
      event('VET', candidate.chainJudgment.passed ? 'completed' : 'blocked', `${candidate.token.symbol} · ${candidate.reason}`, `策略 ${candidate.chainJudgment.policyVersion}，模型 ${candidate.chainJudgment.model}`, candidate.token.id);
    }
    const survivors = eligible.filter((candidate) => candidate.status === 'review_passed');
    if (!survivors.length) return eligible.some((candidate) => candidate.status === 'incomplete')
      ? blocked('已深入审查的候选存在必要证据缺口；本轮未形成可供选择的候选')
      : noTrade('本轮具备完整资料的候选均未通过 AI 阈值');
    checkAbort(signal);
    event('CHIEF', 'running', '正在比较已审查候选', `${survivors.length} 个候选；同时判断相对选择与是否值得交易。`);
    const judgment = await picker.pick(survivors, signal);
    checkAbort(signal);
    if (!judgment.passed) return { status: 'no_trade', reason: 'CHIEF 判断本轮优势不足或多候选选择信心不足', judgment };
    const selected = survivors.find((candidate) => candidate.token.id === judgment.selectedTokenId);
    if (!selected) throw new UpstreamError('invalid_judgment');
    const decidedAt = now();
    if (!eligibleForAi(selected, decidedAt)) return { status: 'blocked', reason: 'CHIEF 返回时必要证据已过期或失效；等待下一轮扫描', judgment };
    return { status: 'proposed', reason: '已形成拟交易意向；尚未计算订单金额，不执行买卖', judgment,
      proposal: { id: randomUUID(), tokenId: selected.token.id, createdAt: new Date(decidedAt).toISOString(), policyVersion: judgment.policyVersion,
        sizeFactor: proposalSizeFactor(selected), socialStatus: 'unverified', execution: 'disabled',
        limitations: [...(judgment.assessment ? ['千问分数为模型估计，阈值仅用于观察评估，未经校准'] : []), '社交正文与账号历史未核验', '持仓集中度为 GMGN 平台口径，未验证排除池地址',
          ...(selected.evidence!.normalized.devHolderRate === null ? ['开发者持仓数据缺失'] : []),
          '尚未计算交易金额、费用及退出条件；不是订单授权'] } };
  } catch (error) {
    if (signal.aborted) throw error;
    run.status = 'partial';
    run.error = { code: error instanceof UpstreamError ? error.code : 'judgment_failed', message: 'AI 判断未完成；停止本轮后续判断和选币，保留已取得记录。' };
    logger.log('error', 'judgment.failed', { runId: run.id, code: run.error.code, networkCode: error instanceof UpstreamError ? error.networkCode : undefined });
    event('CHIEF', 'error', 'AI 决策未完成', `${run.error.code} · ${run.error.message}`);
    return blocked(run.error.message);
  }
}

/** Each contract receives an independent CHIEF decision; no batch winner suppresses other intents. */
export async function decideBatch(run:ObservationRun, options:Options & {heldTokenIds:ReadonlySet<string>}):Promise<import('../../shared/batchTrading.ts').CandidateTradingResult[]>{
 const results:import('../../shared/batchTrading.ts').CandidateTradingResult[]=run.candidates.map(c=>({tokenId:c.token.id,status:'pending',reason:'等待逐币审查'}));
 run.candidateResults=results;
 for(let i=0;i<run.candidates.length;i++){
  const candidate=run.candidates[i],result=results[i];
  if(options.signal.aborted)throw new UpstreamError('cancelled');
  if(options.heldTokenIds.has(candidate.token.id)){result.status='skipped';result.reason='已持有该合约，跳过重复买入';continue;}
  if(candidate.status!=='awaiting_review'){result.status=candidate.status==='rejected'?'rejected':'failed';result.reason=candidate.reason;continue;}
  const view:ObservationRun={...run,candidates:[candidate],candidateResults:undefined};
  const decision=await decideObservation(view,options);result.decision=decision;result.reason=decision.reason;
  result.status=decision.status==='proposed'?'proposed':view.error||decision.status==='blocked'?'failed':'rejected';
  if(view.error&&['rate_limited','unauthorized','not_configured','cancelled','free_quota_exhausted','insufficient_balance','network_unavailable'].includes(view.error.code)){
   run.error=view.error;run.status='partial';
   for(const pending of results.slice(i+1)){pending.status='failed';pending.reason='来源不可用，本轮后续审查未完成';}
   break;
  }
 }
 return results;
}
