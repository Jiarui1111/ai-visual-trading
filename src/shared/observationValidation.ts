import {isRecord} from './judgmentValidation.ts';
import { isPaperAccount, isPaperEntry } from './paperTradingValidation.ts';
import { validAssessmentFor } from './modelAssessment.ts';
import { hasValidReview, validChainJudgment, validDecision } from './aiDecisionValidation.ts';
import { isGmgnEvidence } from './gmgnEvidenceValidation.ts';
import { MARKET_PROVIDERS, type CandidateObservation, type ObservationRun, type ObservationSnapshot } from './observation.ts';
import { roles } from './roles.ts';
import { hasValidOptionalGmgnImageUrl } from './tokenImage.ts';

type RecordValue = Record<string, unknown>;
const record = (value: unknown): value is RecordValue => typeof value === 'object' && value !== null && !Array.isArray(value);
const date = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));
const metric = (value: unknown): boolean => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0);
const text = (value: unknown): value is string => typeof value === 'string';
const member = (value: unknown, choices: string[]): boolean => text(value) && choices.includes(value);
const provider = (value: unknown) => MARKET_PROVIDERS.some((source) => source === value);
const signedMetric = (value: unknown) => value === null || typeof value === 'number' && Number.isFinite(value);

function isListing(value: unknown): boolean {
  return record(value) && provider(value.source) && value.timeframe === '1h' && member(value.scope, ['pool', 'token'])
    && typeof value.rank === 'number' && Number.isInteger(value.rank) && value.rank > 0 && date(value.fetchedAt)
    && text(value.sourceUrl) && (value.poolAddress === null || text(value.poolAddress)) && record(value.sourceSnapshot)
    && ['priceUsd', 'liquidityUsd', 'marketCapUsd', 'volume1hUsd', 'trades1h'].every((key) => metric(value[key]))
    && signedMetric(value.priceChange1hPercent);
}

function isSourceReports(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0 && value.length <= MARKET_PROVIDERS.length && new Set(value.map((item) => record(item) ? item.source : '')).size === value.length
    && value.every((item: unknown) => record(item) && provider(item.source) && item.timeframe === '1h'
      && member(item.state, ['pending', 'ready', 'failed', 'not_configured'])
      && typeof item.candidateCount === 'number' && Number.isInteger(item.candidateCount) && item.candidateCount >= 0
      && (item.completedAt === null || date(item.completedAt)) && (item.errorCode === null || text(item.errorCode)));
}

export function isObservationRun(value: unknown): value is ObservationRun {
  if (!record(value) || !text(value.id) || !date(value.startedAt) || !(value.finishedAt === null || date(value.finishedAt))
    || !member(value.status, ['running', 'completed', 'partial', 'failed', 'interrupted'])
    || !member(value.sourceStatus, ['pending', 'ready', 'failed']) || !text(value.ruleVersion)
    || !record(value.decision) || !member(value.decision.status, ['no_trade', 'blocked', 'proposed', 'batch']) || !text(value.decision.reason)
    || !(value.error === null || record(value.error) && text(value.error.code) && text(value.error.message))) return false;
  if (value.feed !== undefined && value.feed !== 'trending-1h') return false;
  if (value.feed === 'trending-1h' && !isSourceReports(value.sources)) return false;
  if (value.sources !== undefined && !isSourceReports(value.sources)) return false;
  if (!Array.isArray(value.candidates) || value.candidates.length > 1000 || !value.candidates.every((candidate: unknown) => {
    if (!record(candidate) || !record(candidate.token) || !member(candidate.status, ['rejected', 'waiting', 'incomplete', 'awaiting_review', 'review_passed'])
      || !text(candidate.reason) || !(candidate.nextReviewAt === null || date(candidate.nextReviewAt))) return false;
    const token = candidate.token;
    if (token.chain !== 'solana' || !text(token.address) || token.id !== `solana:${token.address}` || !text(token.symbol) || !hasValidOptionalGmgnImageUrl(token)
      || !(token.poolAddress === null || text(token.poolAddress)) || !(token.poolCreatedAt === null || date(token.poolCreatedAt)) || !date(token.fetchedAt)
      || !provider(token.source) || !text(token.sourceUrl) || !record(token.sourceSnapshot)
      || !['priceUsd', 'liquidityUsd', 'volume24hUsd', 'marketCapUsd', 'trades24h'].every((key) => metric(token[key]))) return false;
    if (!['volume1hUsd', 'trades1h'].every((key) => token[key] === undefined || metric(token[key]))
      || !(token.priceChange1hPercent === undefined || signedMetric(token.priceChange1hPercent))) return false;
    if (token.listings !== undefined && (!Array.isArray(token.listings) || token.listings.length < 1 || token.listings.length > 1000 || !token.listings.every(isListing))) return false;
    if (!Array.isArray(candidate.checks) || !candidate.checks.every((check: unknown) => record(check)
      && text(check.code) && text(check.label) && metric(check.value) && typeof check.minimum === 'number' && Number.isFinite(check.minimum)
      && metric(check.maximum) && text(check.unit) && member(check.status, ['passed', 'rejected', 'unknown']))) return false;
    if (candidate.evidence !== undefined && !isGmgnEvidence(candidate.evidence, token.id as string)) return false;
    if (candidate.chainJudgment !== undefined && !validChainJudgment(candidate.chainJudgment, candidate as unknown as CandidateObservation)) return false;
    if (candidate.status === 'review_passed' && !hasValidReview(candidate as unknown as CandidateObservation)) return false;
    const judgment = candidate.judgment;
    return judgment === null || record(judgment) && text(judgment.model) && text(judgment.questionVersion) && record(judgment.input)
      && validAssessmentFor(judgment.model, judgment.assessment, judgment.inputTokens)
      && record(judgment.answers) && ['momentum_already_spent', 'liquidity_fits_ticket'].every((key) => {
        const answer = (judgment.answers as RecordValue)[key];
        return typeof answer === 'number' && Number.isFinite(answer) && answer >= 0 && answer <= 1;
      }) && typeof judgment.passed === 'boolean' && metric(judgment.inputTokens);
  })) return false;
  if(isRecord(value.decision)&&value.decision.status==='batch'){
    if(typeof value.decision.reason!=='string'||!Array.isArray(value.candidateResults)||value.candidateResults.length!==value.candidates.length||value.paperEntry!==undefined)return false;
    const seen=new Set<string>();
    for(const item of value.candidateResults){
      if(!isRecord(item)||typeof item.tokenId!=='string'||seen.has(item.tokenId)||!value.candidates.some((c:CandidateObservation)=>c.token.id===item.tokenId)
       ||!['pending','skipped','rejected','failed','proposed','filled'].includes(String(item.status))||typeof item.reason!=='string')return false;
      seen.add(item.tokenId);
      if(item.positionId!==undefined&&typeof item.positionId!=='string')return false;
      if(item.decision!==undefined&&(!validDecision(item.decision,value.candidates as CandidateObservation[])||isRecord(item.decision)&&item.decision.status==='proposed'&&(!isRecord(item.decision.proposal)||item.decision.proposal.tokenId!==item.tokenId)))return false;
      if(!['proposed','filled'].includes(String(item.status))&&isRecord(item.decision)&&item.decision.status==='proposed')return false;
      if(['proposed','filled'].includes(String(item.status))&&(!isRecord(item.decision)||item.decision.status!=='proposed'||!isRecord(item.decision.judgment)||!Array.isArray(item.decision.judgment.candidateIds)||item.decision.judgment.candidateIds.length!==1))return false;
      if(item.entry!==undefined&&(!isPaperEntry(item.entry,value as unknown as ObservationRun)||isRecord(item.entry)&&item.entry.status!=='blocked'&&item.entry.plan.tokenId!==item.tokenId))return false;
      if(item.status==='filled'&&(!isRecord(item.entry)||item.entry.status!=='filled'))return false;
    }
  }else if (!validDecision(value.decision, value.candidates as CandidateObservation[])) return false;
  if (value.paperEntry !== undefined && !isPaperEntry(value.paperEntry, value as unknown as ObservationRun)) return false;
  if (value.decision.status === 'proposed' && (value.sourceStatus !== 'ready' || value.feed !== 'trending-1h' || !(value.sources as { state: string }[]).every((source) => source.state === 'ready') || member(value.status, ['failed', 'interrupted']))) return false;
  return Array.isArray(value.events) && value.events.length <= 5000 && value.events.every((event: unknown) => record(event)
    && text(event.id) && date(event.time) && roles.some((role) => role.id === event.role)
    && member(event.status, ['running', 'completed', 'blocked', 'error', 'waiting']) && text(event.title) && text(event.description)
    && (event.candidateId === undefined || text(event.candidateId)));
}

export function isObservationSnapshot(value: unknown): value is ObservationSnapshot {
  return record(value) && (value.paperAccount === undefined || isPaperAccount(value.paperAccount)) && value.mode === 'observation' && value.chain === 'solana' && typeof value.running === 'boolean'
    && typeof value.judgeConfigured === 'boolean' && typeof value.intervalSeconds === 'number' && Number.isFinite(value.intervalSeconds)
    && value.intervalSeconds > 0 && (value.nextRunAt === null || date(value.nextRunAt))
    && (value.latestRun === null || isObservationRun(value.latestRun)) && Array.isArray(value.runs) && value.runs.length <= 20
    && value.runs.every((run: unknown) => record(run) && text(run.id) && date(run.startedAt) && (run.finishedAt === null || date(run.finishedAt))
      && member(run.status, ['running', 'completed', 'partial', 'failed', 'interrupted'])
      && typeof run.candidateCount === 'number' && Number.isInteger(run.candidateCount) && run.candidateCount >= 0);
}
