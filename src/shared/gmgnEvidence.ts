export interface EvidencePart {
  endpoint: '/v1/token/info' | '/v1/token/security' | '/v1/token/pool_info';
  fetchedAt: string | null;
  state: 'ready' | 'failed' | 'skipped';
  errorCode: string | null;
  raw: Record<string, unknown> | null;
}

export interface GmgnEvidence {
  source: 'GMGN';
  tokenId: string;
  info: EvidencePart;
  security: EvidencePart;
  pool: EvidencePart;
  normalized: {
    volume24hUsd: number | null;
    trades24h: number | null;
    poolAddress: string | null;
    poolCreatedAt: string | null;
    mintRenounced: boolean | null;
    freezeRenounced: boolean | null;
    top10HolderRate: number | null;
    devHolderRate: number | null;
    projectX: string | null;
  };
}
