import type { RoleId } from './types.ts';

export interface ObservedToken {
  id: string;
  chain: 'solana';
  address: string;
  symbol: string;
  poolAddress: string;
  poolCreatedAt: string | null;
  fetchedAt: string;
  source: 'GeckoTerminal';
  sourceUrl: string;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  marketCapUsd: number | null;
  trades24h: number | null;
  sourceSnapshot: Record<string, unknown>;
}

export interface RuleCheck {
  code: string;
  label: string;
  value: number | null;
  minimum: number;
  maximum: number | null;
  status: 'passed' | 'rejected' | 'unknown';
  unit: string;
}

export interface MarketJudgment {
  model: string;
  questionVersion: string;
  answers: { momentum_already_spent: number; liquidity_fits_ticket: number };
  passed: boolean;
  input: Record<string, unknown>;
  inputTokens: number | null;
}

export interface CandidateObservation {
  token: ObservedToken;
  status: 'rejected' | 'waiting' | 'incomplete' | 'awaiting_review';
  reason: string;
  checks: RuleCheck[];
  nextReviewAt: string | null;
  judgment: MarketJudgment | null;
}

export interface ObservationEvent {
  id: string;
  time: string;
  role: RoleId;
  status: 'running' | 'completed' | 'blocked' | 'error' | 'waiting';
  title: string;
  description: string;
  candidateId?: string;
}

export interface ObservationRun {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: 'running' | 'completed' | 'partial' | 'failed' | 'interrupted';
  ruleVersion: string;
  candidates: CandidateObservation[];
  events: ObservationEvent[];
  sourceStatus: 'pending' | 'ready' | 'failed';
  error: { code: string; message: string } | null;
  decision: { status: 'no_trade' | 'blocked'; reason: string };
}

export type RunSummary = Pick<ObservationRun, 'id' | 'startedAt' | 'finishedAt' | 'status'> & { candidateCount: number };

export interface ObservationSnapshot {
  mode: 'observation';
  chain: 'solana';
  intervalSeconds: number;
  nextRunAt: string | null;
  running: boolean;
  judgeConfigured: boolean;
  latestRun: ObservationRun | null;
  runs: RunSummary[];
}
