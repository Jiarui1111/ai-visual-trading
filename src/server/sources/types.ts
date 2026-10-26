import type { MarketProvider, ObservedToken, SourceReport } from '../../shared/observation.ts';

export interface TrendingProvider {
  readonly name: MarketProvider;
  collect(signal: AbortSignal): Promise<ObservedToken[]>;
}

export interface MarketBatch {
  tokens: ObservedToken[];
  reports: SourceReport[];
}

export interface MarketSource {
  collect(signal: AbortSignal): Promise<MarketBatch>;
}
