import type {BatchDecision,CandidateTradingResult} from './batchTrading.ts';
import type { PaperAccountSnapshot, PaperEntryResult } from './paperTrading.ts';
import type { ModelAssessment } from './modelAssessment.ts';
import type { ChainJudgment, ObservationDecision } from './aiDecision.ts';
import type { GmgnEvidence } from './gmgnEvidence.ts';
import type { RoleId } from './types.ts';

export const MARKET_PROVIDERS = ['GeckoTerminal', 'GMGN', 'OKX'] as const;
export const ACTIVE_MARKET_PROVIDERS = ['GMGN'] as const;
export type MarketProvider = (typeof MARKET_PROVIDERS)[number];

export interface TrendingListing {
  source: MarketProvider;
  timeframe: '1h';
  rank: number;
  scope: 'pool' | 'token';
  fetchedAt: string;
  sourceUrl: string;
  poolAddress: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  marketCapUsd: number | null;
  volume1hUsd: number | null;
  trades1h: number | null;
  priceChange1hPercent: number | null;
  sourceSnapshot: Record<string, unknown>;
}

export interface SourceReport {
  source: MarketProvider;
  timeframe: '1h';
  state: 'pending' | 'ready' | 'failed' | 'not_configured';
  candidateCount: number;
  completedAt: string | null;
  errorCode: string | null;
}

export interface ObservedToken {
  id: string;
  chain: 'solana';
  address: string;
  symbol: string;
  imageUrl?: string;
  poolAddress: string | null;
  poolCreatedAt: string | null;
  fetchedAt: string;
  source: MarketProvider;
  sourceUrl: string;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  marketCapUsd: number | null;
  trades24h: number | null;
  volume1hUsd?: number | null;
  trades1h?: number | null;
  priceChange1hPercent?: number | null;
  listings?: TrendingListing[];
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
  assessment?: ModelAssessment;
  model: string;
  questionVersion: string;
  answers: { momentum_already_spent: number; liquidity_fits_ticket: number };
  passed: boolean;
  input: Record<string, unknown>;
  inputTokens: number | null;
}

export interface CandidateObservation {
  token: ObservedToken;
  evidence?: GmgnEvidence;
  status: 'rejected' | 'waiting' | 'incomplete' | 'awaiting_review' | 'review_passed';
  reason: string;
  checks: RuleCheck[];
  nextReviewAt: string | null;
  judgment: MarketJudgment | null;
  chainJudgment?: ChainJudgment;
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
  paperEntry?: PaperEntryResult;
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: 'running' | 'completed' | 'partial' | 'failed' | 'interrupted';
  ruleVersion: string;
  candidates: CandidateObservation[];
  events: ObservationEvent[];
  sourceStatus: 'pending' | 'ready' | 'failed';
  feed?: 'trending-1h';
  sources?: SourceReport[];
  error: { code: string; message: string } | null;
  decision: ObservationDecision | BatchDecision;
  candidateResults?: CandidateTradingResult[];
}

export type RunSummary = Pick<ObservationRun, 'id' | 'startedAt' | 'finishedAt' | 'status'> & { candidateCount: number };

export interface ObservationSnapshot {
  paperAccount?: PaperAccountSnapshot;
  mode: 'observation';
  chain: 'solana';
  intervalSeconds: number;
  nextRunAt: string | null;
  running: boolean;
  judgeConfigured: boolean;
  latestRun: ObservationRun | null;
  runs: RunSummary[];
}
