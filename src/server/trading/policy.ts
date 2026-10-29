export const PAPER_POLICY = Object.freeze({
  version: 'paper-entry-v1' as const,
  initialCashMicros: 1000000000, cashBudgetBps: 500, liquidityBudgetBps: 25,
  minimumBudgetMicros: 5000000, minimumLiquidityMicros: 12000000000,
  feeBps: 30, slippageBps: 50, quoteAgeMs: 60000, proposalAgeMs: 1200000,
});
export class PaperTradingError extends Error {
  readonly code: string;
  constructor(code: string) { super(code); this.code = code; }
}
