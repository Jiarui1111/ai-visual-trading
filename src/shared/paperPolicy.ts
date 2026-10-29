export const PAPER_ENTRY_POLICY = Object.freeze({
  version: 'paper-entry-v1' as const,
  initialCashMicros: 1000000000, cashBudgetBps: 500, liquidityBudgetBps: 25,
  minimumBudgetMicros: 5000000, minimumLiquidityMicros: 12000000000,
  feeBps: 30, slippageBps: 50, quoteAgeMs: 60000, proposalAgeMs: 1200000,
});

export const PAPER_EXIT_POLICY = Object.freeze({version:'paper-exit-v1' as const, stopLossBps:1000, takeProfitBps:2000, maximumHoldMs:3600000, intervalMs:30000});
