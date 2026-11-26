import type {PaperLedgerEntry} from './paperLedger.ts';
import type {ExitPolicySnapshot} from './exitPolicy.ts';
export interface PaperQuote {
  source: 'GMGN'; tokenId: string; poolAddress: string; fetchedAt: string;
  pricePicoUsd: string; liquidityMicros: number;
}
export interface PaperBuyPlan {
  id: string; runId: string; proposalId: string; tokenId: string; symbol: string;
  imageUrl?: string;
  policyVersion: 'paper-entry-v1'; createdAt: string; proposalCreatedAt: string;
  accountVersion: number; cashBeforeMicros: number; sizeFactor: number; quote: PaperQuote;
  budgetMicros: number; notionalMicros: number; feeMicros: number; debitMicros: number;
  feeBps: number; slippageBps: number; executionPricePicoUsd: string; quantityAtoms: string;
}
export interface PaperFill {
  id: string; planId: string; runId: string; proposalId: string; tokenId: string; symbol: string;
  imageUrl?: string;
  policyVersion: 'paper-entry-v1'; createdAt: string; quantityAtoms: string; executionPricePicoUsd: string;
  notionalMicros: number; feeMicros: number; debitMicros: number; cashAfterMicros: number;
}
export interface PaperPosition {
  id: string; tokenId: string; symbol: string; openedAt: string;
  imageUrl?: string;
  quantityAtoms: string; executionPricePicoUsd: string; costMicros: number;
}
export interface PaperAccountSnapshot {
  mode: 'paper'; policyVersion: 'paper-entry-v1'; autoExecution: boolean;
  executionBlockedReason: 'exit_monitoring_unavailable' | 'auto_execution_disabled' | 'monitor_not_running' | null;
  ledger?: PaperLedgerEntry[];
  sales?: PaperSale[]; realizedPnlMicros?: number; risk?: PaperRiskState;
  initialCashMicros: number; cashMicros: number; version: number;
  positions?: PaperPosition[]; positionRisks?: Record<string, PaperRiskState>;
  position?: PaperPosition | null; fills: PaperFill[];
}
export type PaperEntryResult = { status: 'preview'; reason: string; plan: PaperBuyPlan }
  | { status: 'filled'; reason: string; plan: PaperBuyPlan; fill: PaperFill }
  | { status: 'blocked'; reason: string; code: string };

export type PaperExitReason = 'stop_loss' | 'take_profit' | 'max_hold' | 'manual_stop';
export interface PaperExitAssessment {
  policyVersion: 'paper-exit-v1'; positionId: string; tokenId: string; checkedAt: string;
  exitPolicy?:ExitPolicySnapshot;
  openedAt?:string;
  quote: PaperQuote; quantityAtoms: string; executionPricePicoUsd: string;
  notionalMicros: number; feeMicros: number; creditMicros: number; costMicros: number; pnlMicros: number;
  reason: PaperExitReason | 'hold';
}
export interface PaperSale extends Omit<PaperExitAssessment,'reason'> {
  id: string; symbol: string; imageUrl?: string; reason: PaperExitReason; createdAt: string; cashAfterMicros: number;
}
export interface PaperRiskState {
  status: 'flat' | 'holding' | 'signal' | 'sold' | 'blocked' | 'error';
  checkedAt: string; code: string | null; assessment?: PaperExitAssessment;
}
