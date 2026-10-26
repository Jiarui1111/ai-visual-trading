import type { GmgnEvidence } from './gmgnEvidence.ts';
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const metric = (value: unknown) => value === null || typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function isGmgnEvidence(value: unknown, tokenId: string): value is GmgnEvidence {
  if (!record(value) || value.source !== 'GMGN' || value.tokenId !== tokenId || !record(value.normalized)) return false;
  const endpoints = { info: '/v1/token/info', security: '/v1/token/security', pool: '/v1/token/pool_info' };
  for (const key of ['info', 'security', 'pool'] as const) {
    const part = value[key];
    if (!record(part) || part.endpoint !== endpoints[key]) return false;
    if (part.state === 'ready') { if (!date(part.fetchedAt) || !record(part.raw) || part.errorCode !== null) return false; }
    else if (part.state === 'failed') { if (!date(part.fetchedAt) || part.raw !== null || typeof part.errorCode !== 'string') return false; }
    else if (part.state === 'skipped') { if (part.fetchedAt !== null || part.raw !== null || typeof part.errorCode !== 'string') return false; }
    else return false;
  }
  const normalized = value.normalized;
  return ['volume24hUsd', 'trades24h'].every((key) => metric(normalized[key]))
    && ['mintRenounced', 'freezeRenounced'].every((key) => normalized[key] === null || typeof normalized[key] === 'boolean')
    && ['top10HolderRate', 'devHolderRate'].every((key) => metric(normalized[key]) && (normalized[key] === null || (normalized[key] as number) <= 1))
    && (normalized.poolCreatedAt === null || date(normalized.poolCreatedAt))
    && ['poolAddress', 'projectX'].every((key) => normalized[key] === null || typeof normalized[key] === 'string');
}
