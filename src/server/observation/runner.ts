import {BatchEntryWorkflow} from '../trading/batchEntryWorkflow.ts';
import {openPositions} from '../../shared/tradingAccount.ts';
import type {PaperRiskMonitor} from '../trading/riskMonitor.ts';
import type { PaperEntryWorkflow } from '../trading/entryWorkflow.ts';
import type { ChainJudge } from '../judgments/chainJudge.ts';
import type { CandidatePicker } from '../judgments/candidatePicker.ts';
import { decideObservation, decideBatch } from './decisionWorkflow.ts';
import { logger as defaultLogger, type Logger } from '../logging/logger.ts';
import { randomUUID } from 'node:crypto';
import { ACTIVE_MARKET_PROVIDERS, type ObservationEvent, type ObservationRun, type ObservationSnapshot } from '../../shared/observation.ts';
import type { MarketJudge } from '../judgments/marketJudge.ts';
import type { MarketSource } from '../sources/types.ts';
import { UpstreamError } from '../sources/http.ts';
import type { ObservationStore } from '../storage/observationStore.ts';
import { evidenceStopsBatch, type TokenEvidenceSource } from '../sources/gmgn/evidence.ts';
import { applyEvidence, reviewEvidence } from './evidenceReview.ts';
import { evaluateCandidate, RULE_VERSION } from './rules.ts';

export class ObservationRunner {
  private batchTrading:boolean;
  private store: ObservationStore;
  private paperEntry?: PaperEntryWorkflow;
  private riskMonitor?:PaperRiskMonitor;
  private logger: Logger;
  private source: MarketSource;
  private evidence?: TokenEvidenceSource;
  private judge: MarketJudge;
  private chainJudge?: ChainJudge;
  private picker?: CandidatePicker;
  private now: () => number;
  private intervalMs: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private active: Promise<boolean> | null = null;
  private controller: AbortController | null = null;
  private stopped = false;
  private started = false;
  private nextRunAt: string | null = null;

  constructor(options: { batchTrading?:boolean; riskMonitor?:PaperRiskMonitor; paperEntry?: PaperEntryWorkflow; logger?: Logger; store: ObservationStore; source: MarketSource; evidence?: TokenEvidenceSource; judge: MarketJudge; chainJudge?: ChainJudge; picker?: CandidatePicker; now?: () => number; intervalMs?: number }) {
    this.batchTrading=options.batchTrading??false;
    this.logger = options.logger ?? defaultLogger;
    this.store = options.store;
    this.paperEntry = options.paperEntry;
    this.riskMonitor=options.riskMonitor;
    this.source = options.source;
    this.evidence = options.evidence;
    this.judge = options.judge;
    this.chainJudge = options.chainJudge; this.picker = options.picker;
    this.now = options.now ?? Date.now;
    this.intervalMs = options.intervalMs ?? 600000;
  }

  snapshot(): ObservationSnapshot {
    return { paperAccount: this.riskMonitor?.accountSnapshot()??this.store.paper.snapshot(), mode: 'observation', chain: 'solana', intervalSeconds: this.intervalMs / 1000,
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
      this.logger.log(status === 'error' ? 'error' : status === 'blocked' || status === 'waiting' ? 'warn' : 'info', 'agent.event', { runId: run.id, role, status, title, description, candidateId });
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
      event('SCAN', 'running', '正在检查版本化观察阈值', '流动性、24h 成交量、市值和交易次数逐项检查；池龄不限制。');
      run.candidates = batch.tokens.map((token) => evaluateCandidate(token, this.now()));
      for (const candidate of run.candidates) {
        event('SCAN', candidate.status === 'awaiting_review' ? 'completed' : candidate.status === 'waiting' ? 'waiting' : 'blocked',
          `${candidate.token.symbol} · ${candidate.reason}`, `${candidate.token.id} · 规则 ${RULE_VERSION}`, candidate.token.id);
      }
      if (this.evidence) {
        const selected = run.candidates.filter(candidate => candidate.token.source === 'GMGN');
        for (const candidate of selected) {
          candidate.status = 'incomplete'; candidate.reason = '等待本轮完整取证，尚未完成审查';
        }
        event('VET', 'running', '已安排本轮候选审查',
          `本轮 ${selected.length} 个 GMGN 候选全部顺序取证；遇到限流或来源故障时暂停，未完成的候选不会放行。`);
        for (const candidate of selected) {
          event('VET', 'running', `正在补充 ${candidate.token.symbol} 的 GMGN 证据`, '顺序读取详情、安全与池信息；缺失不等于通过。', candidate.token.id);
          candidate.evidence = await this.evidence.collect(candidate.token, controller.signal);
          const updated = evaluateCandidate(applyEvidence(candidate.token, candidate.evidence), this.now());
          Object.assign(candidate, updated);
          const safety = reviewEvidence(candidate.evidence);
          if (safety === 'rejected') { candidate.status = 'rejected'; candidate.reason = 'Solana 铸币或冻结权限未放弃'; }
          else if (safety === 'incomplete' && candidate.status !== 'rejected') { candidate.status = 'incomplete'; candidate.reason = 'GMGN 取证或 Solana 权限证据不完整'; }
          const failed = [candidate.evidence.info, candidate.evidence.security, candidate.evidence.pool].some((part) => part.state === 'failed');
          if (failed && (!this.batchTrading || evidenceStopsBatch(candidate.evidence))) {
            run.status = 'partial';
            run.error = { code: 'evidence_incomplete', message: '部分 GMGN 证据未完成；保留已采集记录，不将缺失解释为通过。' };
          }
          event('VET', candidate.status === 'awaiting_review' ? 'completed' : 'blocked', `${candidate.token.symbol} · ${candidate.reason}`,
            '数据与硬性检查已记录；通过的候选将继续进入 AI 审查与选币。', candidate.token.id);
          if (evidenceStopsBatch(candidate.evidence)) break;
        }
      }
      event('SCAN', 'completed', '本轮数值初筛完成', `${run.candidates.filter((candidate) => candidate.status === 'awaiting_review').length} 个候选通过数值门槛；通过初筛不代表安全或值得交易。`);
      const allSourcesReady = batch.reports.every((report) => report.state === 'ready');
      if(this.batchTrading){
       const positions=openPositions(this.store.paper.snapshot()),held=new Set(positions.map(p=>p.tokenId));
       await decideBatch(run,{judge:this.judge,chainJudge:this.chainJudge,picker:this.picker,signal:controller.signal,now:this.now,event,logger:this.logger,heldTokenIds:held});
       for(const item of run.candidateResults??[])if(item.status==='skipped')item.positionId=positions.find(p=>p.tokenId===item.tokenId)?.id;
       run.decision={status:'batch',reason:'逐币审查完成，按结果分别处理买入与跳过'};
      }else run.decision = await decideObservation(run, { judge: this.judge, chainJudge: this.chainJudge, picker: this.picker,
        signal: controller.signal, now: this.now, event, logger: this.logger });
      event('CHIEF', run.decision.status === 'blocked' ? 'blocked' : 'completed',
        run.decision.status === 'batch' ? '本轮逐币审查完成' : run.decision.status === 'proposed' ? '已形成拟交易意向（未下单）' : run.decision.status === 'no_trade' ? '本轮不交易' : '等待审查完成，暂停选币', run.decision.reason,
        run.decision.status === 'proposed' ? run.decision.proposal.tokenId : undefined);
      if (run.decision.status === 'proposed' && this.paperEntry) {
        event('SIZE','running','正在计算仓位','重新读取 GMGN 主池报价，检查现金预算、流动性、费用与滑点。',run.decision.proposal.tokenId);
        run.paperEntry = await this.paperEntry.prepare(run,controller.signal);
        event('SIZE',run.paperEntry.status === 'preview' ? 'completed' : 'blocked',run.paperEntry.status === 'preview' ? '仓位预览已保存' : '仓位计算未完成',run.paperEntry.reason,run.decision.proposal.tokenId);
        event('FILLS','blocked','成交尚未执行',this.riskMonitor?.accountSnapshot().autoExecution?'等待本轮扫描完整保存后复核成交条件。':'自动成交关闭；当前只保存仓位预览。',run.decision.proposal.tokenId);
      }
      if (run.status === 'running') run.status = allSourcesReady ? 'completed' : 'partial';
      if(run.decision.status==='batch'&&run.status!=='completed')for(const item of run.candidateResults??[])if(item.status==='proposed'){item.status='failed';item.reason='本轮来源中断，本笔未成交';item.decision={status:'blocked',reason:item.reason};}
      if(run.decision.status==='batch'&&run.status==='completed'&&this.paperEntry&&this.riskMonitor){
       run.finishedAt=time();this.store.save(run);
       await new BatchEntryWorkflow(this.store.paper,this.paperEntry,this.riskMonitor,r=>this.store.save(r)).execute(run,controller.signal,event);
      }
    } catch (error) {
      run.status = controller.signal.aborted ? 'interrupted' : 'failed';
      if (run.sourceStatus === 'pending') run.sourceStatus = 'failed';
      run.error = { code: controller.signal.aborted ? 'cancelled' : error instanceof UpstreamError ? error.code : 'scan_failed',
        message: controller.signal.aborted ? '服务正在停止，本轮扫描中断。' : '本轮扫描失败；没有用示例数据替代，后台会在下一周期重试。' };
      if(run.decision.status!=='batch')run.decision = { status: 'blocked', reason: run.error.message };
      if (run.paperEntry) run.paperEntry = { status:'blocked', code:run.error.code, reason:'本轮中断，仓位预览不再有效' };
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
    if(run.status==='completed'&&run.paperEntry?.status==='preview'&&this.riskMonitor) {
      try {
        const fill=this.riskMonitor.enter(run,controller.signal);
        if(fill) {
          // fill() saved this result in the same transaction as cash and position.
          run.paperEntry={status:'filled',reason:'已成交，持仓交由 RISK 监控',plan:run.paperEntry.plan,fill};
          event('FILLS','completed','买入已成交','现金、费用和持仓已在同一事务记录；等待独立 RISK 检查。',fill.tokenId);
        }
      }catch(error) {
        // Never overwrite an already committed fill with a failed/no-trade scan.
        this.logger.log('error','agent.event',{runId:run.id,role:'FILLS',status:'error',title:'成交或事件保存未完成',description:error instanceof UpstreamError ? error.code : 'paper_fill_failed'});
      }
    }
    return true;
  }
}
