export interface PaperQuote {
  source: 'GMGN'; tokenId: string; poolAddress: string; fetchedAt: string;
  pricePicoUsd: string; liquidityMicros: number;
}
export interface PaperBuyPlan {
  id: string; runId: string; proposalId: string; tokenId: string; symbol: string;
  policyVersion: 'paper-entry-v1'; createdAt: string; proposalCreatedAt: string;
  accountVersion: number; cashBeforeMicros: number; sizeFactor: number; quote: PaperQuote;
  budgetMicros: number; notionalMicros: number; feeMicros: number; debitMicros: number;
  feeBps: number; slippageBps: number; executionPricePicoUsd: string; quantityAtoms: string;
}
export interface PaperFill {
  id: string; planId: string; runId: string; proposalId: string; tokenId: string; symbol: string;
  policyVersion: 'paper-entry-v1'; createdAt: string; quantityAtoms: string; executionPricePicoUsd: string;
  notionalMicros: number; feeMicros: number; debitMicros: number; cashAfterMicros: number;
}
export interface PaperPosition {
  id: string; tokenId: string; symbol: string; openedAt: string;
  quantityAtoms: string; executionPricePicoUsd: string; costMicros: number;
}
export interface PaperAccountSnapshot {
  mode: 'paper'; policyVersion: 'paper-entry-v1'; autoExecution: false;
  executionBlockedReason: 'exit_monitoring_unavailable';
  initialCashMicros: number; cashMicros: number; version: number;
  position: PaperPosition | null; fills: PaperFill[];
}
export type PaperEntryResult = { status: 'preview'; reason: string; plan: PaperBuyPlan }
  | { status: 'blocked'; reason: string; code: string };
