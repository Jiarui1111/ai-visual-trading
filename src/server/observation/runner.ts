import { logger as defaultLogger, type Logger } from '../logging/logger.ts';
import { randomUUID } from 'node:crypto';
import { ACTIVE_MARKET_PROVIDERS, type ObservationEvent, type ObservationRun, type ObservationSnapshot } from '../../shared/observation.ts';
import type { MarketJudge } from '../judgments/jevMarketJudge.ts';
import type { MarketSource } from '../sources/types.ts';
import { UpstreamError } from '../sources/http.ts';
import type { ObservationStore } from '../storage/observationStore.ts';
import { evidenceStopsBatch, type TokenEvidenceSource } from '../sources/gmgn/evidence.ts';
import { applyEvidence, reviewEvidence } from './evidenceReview.ts';
import { evaluateBasicCandidate, evaluateCandidate, RULE_VERSION } from './rules.ts';

export class ObservationRunner {
  private store: ObservationStore;
  private logger: Logger;
  private source: MarketSource;
  private evidence?: TokenEvidenceSource;
  private judge: MarketJudge;
  private now: () => number;
  private intervalMs: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private active: Promise<boolean> | null = null;
  private controller: AbortController | null = null;
  private stopped = false;
  private started = false;
  private nextRunAt: string | null = null;

  constructor(options: { logger?: Logger; store: ObservationStore; source: MarketSource; evidence?: TokenEvidenceSource; judge: MarketJudge; now?: () => number; intervalMs?: number }) {
    this.logger = options.logger ?? defaultLogger;
    this.store = options.store;
    this.source = options.source;
    this.evidence = options.evidence;
    this.judge = options.judge;
    this.now = options.now ?? Date.now;
    this.intervalMs = options.intervalMs ?? 900000;
  }

  snapshot(): ObservationSnapshot {
    return { mode: 'observation', chain: 'solana', intervalSeconds: this.intervalMs / 1000,
      nextRunAt: this.nextRunAt, running: this.active !== null, judgeConfigured: this.judge.configured,
      latestRun: this.store.latest(), runs: this.store.list() };
  }

  start(): void {
    if (this.started || this.stopped) return;
    this.started = true;
    void this.loop();
  }

  private async loop(): Promise<void> {
    try { await this.runOnce(); }
    catch { this.logger.log('error', 'scan.persistence_failed', { code: 'persistence_failed' }); }
    if (this.stopped) return;
    this.nextRunAt = new Date(this.now() + this.intervalMs).toISOString();
    this.logger.log('info', 'scan.scheduled', { nextRunAt: this.nextRunAt, intervalSeconds: this.intervalMs / 1000 });
    this.timer = setTimeout(() => { this.nextRunAt = null; void this.loop(); }, this.intervalMs);
  }

  runOnce(): Promise<boolean> {
    if (this.active || this.stopped) return Promise.resolve(false);
    const work = this.execute();
    this.active = work;
    return work.finally(() => { this.active = null; });
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.nextRunAt = null;
    this.controller?.abort();
    await this.active;
  }

  private async execute(): Promise<boolean> {
    const controller = new AbortController();
    this.controller = controller;
    const time = () => new Date(this.now()).toISOString();
    const run: ObservationRun = { id: randomUUID(), startedAt: time(), finishedAt: null, status: 'running',
      ruleVersion: RULE_VERSION, candidates: [], events: [], sourceStatus: 'pending', error: null, feed: 'trending-1h',
      sources: ACTIVE_MARKET_PROVIDERS.map((source) => ({ source, timeframe: '1h', state: 'pending', candidateCount: 0, completedAt: null, errorCode: null })),
      decision: { status: 'blocked', reason: '扫描进行中' } };
    const event = (role: ObservationEvent['role'], status: ObservationEvent['status'], title: string, description: string, candidateId?: string) => {
      run.events.push({ id: randomUUID(), time: time(), role, status, title, description, ...(candidateId ? { candidateId } : {}) });
      this.store.save(run);
      this.logger.log(status === 'error' ? 'error' : status === 'blocked' || status === 'waiting' ? 'warn' : 'info', 'agent.event', { runId: run.id, role, status });
    };
    this.logger.log('info', 'scan.started', { runId: run.id, intervalSeconds: this.intervalMs / 1000 });
    try {
      event('CRAWLER', 'running', '正在读取 GMGN Solana 1h 热门榜', '读取 GMGN 热门榜，保存排名、时间与采集状态。');
      const batch = await this.source.collect(controller.signal);
      run.sources = batch.reports;
      for (const report of batch.reports) this.logger.log(report.state === 'ready' ? 'info' : 'error', report.state === 'ready' ? 'source.completed' : 'source.failed', {
        runId: run.id, source: report.source, status: report.state, candidateCount: report.candidateCount, code: report.errorCode ?? undefined,
      });
      const available = batch.reports.filter((report) => report.state === 'ready');
      if (!available.length) throw new UpstreamError('all_sources_unavailable');
      run.sourceStatus = 'ready';
      event('CRAWLER', 'completed', `热门榜合并后 ${batch.tokens.length} 个候选`, `${available.length}/${batch.reports.length} 个来源可用；以链和合约去重，各来源快照分别保存。`);
      for (const report of batch.reports.filter((report) => report.state !== 'ready')) {
        event('CRAWLER', report.state === 'not_configured' ? 'blocked' : 'error', `${report.source} 1h 热门榜未完成`, report.errorCode ?? 'source_failed');
      }
      event('SCAN', 'running', '正在检查版本化观察阈值', '池龄、流动性、24h 成交量、市值和交易次数逐项检查。');
      run.candidates = batch.tokens.map((token) => evaluateCandidate(token, this.now()));
      for (const candidate of run.candidates) {
        event('SCAN', candidate.status === 'awaiting_review' ? 'completed' : candidate.status === 'waiting' ? 'waiting' : 'blocked',
          `${candidate.token.symbol} · ${candidate.reason}`, `${candidate.token.id} · 规则 ${RULE_VERSION}`, candidate.token.id);
      }
      if (this.evidence) {
        const shortlist = run.candidates.filter((candidate) => candidate.token.source === 'GMGN'
          && !evaluateBasicCandidate(candidate.token).some((check) => check.status === 'rejected'));
        for (const candidate of shortlist) {
          candidate.status = 'incomplete'; candidate.reason = '本轮未深入审查；每轮最多取证 3 个候选';
        }
        for (const candidate of shortlist.slice(0, 3)) {
          event('VET', 'running', `正在补充 ${candidate.token.symbol} 的 GMGN 证据`, '顺序读取详情、安全与池信息；缺失不等于通过。', candidate.token.id);
          candidate.evidence = await this.evidence.collect(candidate.token, controller.signal);
          const updated = evaluateCandidate(applyEvidence(candidate.token, candidate.evidence), this.now());
          Object.assign(candidate, updated);
          const safety = reviewEvidence(candidate.evidence);
          if (safety === 'rejected') { candidate.status = 'rejected'; candidate.reason = 'Solana 铸币或冻结权限未放弃'; }
          else if (safety === 'incomplete' && candidate.status !== 'rejected') { candidate.status = 'incomplete'; candidate.reason = 'GMGN 取证或 Solana 权限证据不完整'; }
          const failed = [candidate.evidence.info, candidate.evidence.security, candidate.evidence.pool].some((part) => part.state === 'failed');
          if (failed) {
            run.status = 'partial';
            run.error = { code: 'evidence_incomplete', message: '部分 GMGN 证据未完成；保留已采集记录，不将缺失解释为通过。' };
          }
          event('VET', candidate.status === 'awaiting_review' ? 'completed' : 'blocked', `${candidate.token.symbol} · ${candidate.reason}`,
            '只完成数据与硬性检查；链上 AI 审查与最终选币尚未接入。', candidate.token.id);
          if (evidenceStopsBatch(candidate.evidence)) break;
        }
      }
      event('SCAN', 'completed', '本轮数值初筛完成', `${run.candidates.filter((candidate) => candidate.status === 'awaiting_review').length} 个候选通过数值门槛；通过初筛不代表安全或值得交易。`);
      const eligible = run.candidates.filter((candidate) => candidate.status === 'awaiting_review');
      if (eligible.length) {
        event('VET', 'blocked', '链上 AI 审查尚未接入', '已采集事实不代表完整安全审查；可卖出性、持币口径和链上 AI 问题仍需核验。');
        event('SOCIAL', 'blocked', '项目社交证据尚未接入', '未读取项目账号正文与账号关联证据；不生成社交判断。');
        if (!this.judge.configured) event('VET', 'blocked', 'Jev 市场判断未接入', '配置 TYPESAFE_API_KEY 后，可对少量通过初筛的候选进行结构化市场判断。');
        else {
          for (const candidate of eligible.slice(0, 3)) {
            event('VET', 'running', `正在读取 ${candidate.token.symbol} 的 Jev 市场判断`, '仅判断已提供的市场指标；此结果不代替完整链上安全审查。', candidate.token.id);
            try {
              candidate.judgment = await this.judge.evaluate(candidate.token, controller.signal);
              if (!candidate.judgment.passed) { candidate.status = 'rejected'; candidate.reason = 'Jev 市场数值未通过观察阈值'; }
              event('VET', 'blocked', `${candidate.token.symbol} · 市场判断已记录`, `${candidate.judgment.model}；完整链上 AI 审查仍未接入。`, candidate.token.id);
            } catch (error) {
              if (controller.signal.aborted) throw error;
              this.logger.log('error', 'judgment.failed', { runId: run.id, code: error instanceof UpstreamError ? error.code : 'judgment_failed', networkCode: error instanceof UpstreamError ? error.networkCode : undefined });
              run.status = 'partial';
              run.error = { code: error instanceof UpstreamError ? error.code : 'judgment_failed', message: '模型调用失败；停止本轮模型判断，保留原始候选和初筛结果。' };
              event('VET', 'error', 'Jev 判断未完成', `${run.error.code} · ${run.error.message}`, candidate.token.id);
              break;
            }
          }
        }
      }
      const allSourcesReady = batch.reports.every((report) => report.state === 'ready');
      const allRejected = allSourcesReady && run.candidates.every((candidate) => candidate.status === 'rejected');
      run.decision = !allSourcesReady ? { status: 'blocked', reason: '部分热门榜不可用；只保留已获取的候选，本轮来源不完整' }
        : allRejected ? { status: 'no_trade', reason: run.candidates.length ? '已获取的热门候选均未通过当前观察检查' : 'GMGN 热门榜未返回可观察的候选' }
        : { status: 'blocked', reason: '候选尚未完成必要证据与 AI 审查，本轮不选币、不生成拟交易计划' };
      event('CHIEF', allRejected ? 'completed' : 'blocked', allRejected ? '本轮不交易' : '等待审查完成，暂停选币', run.decision.reason);
      if (run.status === 'running') run.status = allSourcesReady ? 'completed' : 'partial';
    } catch (error) {
      run.status = controller.signal.aborted ? 'interrupted' : 'failed';
      if (run.sourceStatus === 'pending') run.sourceStatus = 'failed';
      run.error = { code: controller.signal.aborted ? 'cancelled' : error instanceof UpstreamError ? error.code : 'scan_failed',
        message: controller.signal.aborted ? '服务正在停止，本轮扫描中断。' : '本轮扫描失败；没有用示例数据替代，后台会在下一周期重试。' };
      run.decision = { status: 'blocked', reason: run.error.message };
      run.sources = run.sources?.map((report) => report.state === 'pending' ? { ...report, state: 'failed', completedAt: time(), errorCode: run.error!.code } : report);
      event('CRAWLER', 'error', '扫描未完成', `${run.error.code} · ${run.error.message}`);
    } finally {
      run.finishedAt = time();
      this.logger.log(run.status === 'failed' ? 'error' : run.status === 'partial' || run.status === 'interrupted' ? 'warn' : 'info', 'scan.finished', {
        runId: run.id, status: run.status, candidateCount: run.candidates.length,
        durationMs: this.now() - Date.parse(run.startedAt), code: run.error?.code,
      });
      try { this.store.save(run); } finally { this.controller = null; }
    }
    return true;
  }
}
