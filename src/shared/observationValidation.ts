import type { ObservationRun, ObservationSnapshot } from './observation.ts';
import { roles } from './roles.ts';

type RecordValue = Record<string, unknown>;
const record = (value: unknown): value is RecordValue => typeof value === 'object' && value !== null && !Array.isArray(value);
const date = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));
const metric = (value: unknown): boolean => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0);
const text = (value: unknown): value is string => typeof value === 'string';
const member = (value: unknown, choices: string[]): boolean => text(value) && choices.includes(value);

export function isObservationRun(value: unknown): value is ObservationRun {
  if (!record(value) || !text(value.id) || !date(value.startedAt) || !(value.finishedAt === null || date(value.finishedAt))
    || !member(value.status, ['running', 'completed', 'partial', 'failed', 'interrupted'])
    || !member(value.sourceStatus, ['pending', 'ready', 'failed']) || !text(value.ruleVersion)
    || !record(value.decision) || !member(value.decision.status, ['no_trade', 'blocked']) || !text(value.decision.reason)
    || !(value.error === null || record(value.error) && text(value.error.code) && text(value.error.message))) return false;
  if (!Array.isArray(value.candidates) || value.candidates.length > 1000 || !value.candidates.every((candidate: unknown) => {
    if (!record(candidate) || !record(candidate.token) || !member(candidate.status, ['rejected', 'waiting', 'incomplete', 'awaiting_review'])
      || !text(candidate.reason) || !(candidate.nextReviewAt === null || date(candidate.nextReviewAt))) return false;
    const token = candidate.token;
    if (token.chain !== 'solana' || !text(token.address) || token.id !== `solana:${token.address}` || !text(token.symbol)
      || !text(token.poolAddress) || !(token.poolCreatedAt === null || date(token.poolCreatedAt)) || !date(token.fetchedAt)
      || token.source !== 'GeckoTerminal' || !text(token.sourceUrl) || !record(token.sourceSnapshot)
      || !['priceUsd', 'liquidityUsd', 'volume24hUsd', 'marketCapUsd', 'trades24h'].every((key) => metric(token[key]))) return false;
    if (!Array.isArray(candidate.checks) || !candidate.checks.every((check: unknown) => record(check)
      && text(check.code) && text(check.label) && metric(check.value) && typeof check.minimum === 'number' && Number.isFinite(check.minimum)
      && metric(check.maximum) && text(check.unit) && member(check.status, ['passed', 'rejected', 'unknown']))) return false;
    const judgment = candidate.judgment;
    return judgment === null || record(judgment) && text(judgment.model) && text(judgment.questionVersion) && record(judgment.input)
      && record(judgment.answers) && ['momentum_already_spent', 'liquidity_fits_ticket'].every((key) => {
        const answer = (judgment.answers as RecordValue)[key];
        return typeof answer === 'number' && Number.isFinite(answer) && answer >= 0 && answer <= 1;
      }) && typeof judgment.passed === 'boolean' && metric(judgment.inputTokens);
  })) return false;
  return Array.isArray(value.events) && value.events.length <= 5000 && value.events.every((event: unknown) => record(event)
    && text(event.id) && date(event.time) && roles.some((role) => role.id === event.role)
    && member(event.status, ['running', 'completed', 'blocked', 'error', 'waiting']) && text(event.title) && text(event.description)
    && (event.candidateId === undefined || text(event.candidateId)));
}

export function isObservationSnapshot(value: unknown): value is ObservationSnapshot {
  return record(value) && value.mode === 'observation' && value.chain === 'solana' && typeof value.running === 'boolean'
    && typeof value.judgeConfigured === 'boolean' && typeof value.intervalSeconds === 'number' && Number.isFinite(value.intervalSeconds)
    && value.intervalSeconds > 0 && (value.nextRunAt === null || date(value.nextRunAt))
    && (value.latestRun === null || isObservationRun(value.latestRun)) && Array.isArray(value.runs) && value.runs.length <= 20
    && value.runs.every((run: unknown) => record(run) && text(run.id) && date(run.startedAt) && (run.finishedAt === null || date(run.finishedAt))
      && member(run.status, ['running', 'completed', 'partial', 'failed', 'interrupted'])
      && typeof run.candidateCount === 'number' && Number.isInteger(run.candidateCount) && run.candidateCount >= 0);
}
