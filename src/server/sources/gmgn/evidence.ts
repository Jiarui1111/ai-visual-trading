import { developerHoldingRate } from '../../../shared/gmgnSignals.ts';
import type { GmgnEvidence, EvidencePart } from '../../../shared/gmgnEvidence.ts';
import type { ObservedToken } from '../../../shared/observation.ts';
import { number, object, UpstreamError } from '../http.ts';
import { GmgnClient } from './client.ts';

export interface TokenEvidenceSource {
  collect(token: ObservedToken, signal: AbortSignal): Promise<GmgnEvidence>;
}
export const evidenceStopsBatch = (evidence: GmgnEvidence): boolean => [evidence.info, evidence.security, evidence.pool]
  .some((part) => ['rate_limited', 'unauthorized', 'not_configured', 'cancelled'].includes(part.errorCode ?? ''));

const ratio = (value: unknown): number | null => { const parsed = number(value); return parsed !== null && parsed <= 1 ? parsed : null; };
const boolean = (value: unknown): boolean | null => typeof value === 'boolean' ? value : null;
const address = (value: unknown): string | null => typeof value === 'string' && /^[a-zA-Z0-9]{1,100}$/.test(value) ? value : null;
function timestamp(value: unknown): string | null {
  const seconds = number(value);
  return seconds !== null && seconds > 0 && seconds * 1000 <= Date.now() ? new Date(seconds * 1000).toISOString() : null;
}

export class GmgnEvidenceSource implements TokenEvidenceSource {
  private client: GmgnClient;
  constructor(client: GmgnClient) { this.client = client; }

  async collect(token: ObservedToken, signal: AbortSignal): Promise<GmgnEvidence> {
    const skipped = (endpoint: EvidencePart['endpoint']): EvidencePart => ({ endpoint, state: 'skipped', fetchedAt: null, raw: null, errorCode: 'not_requested' });
    const evidence: GmgnEvidence = { source: 'GMGN', tokenId: token.id,
      info: skipped('/v1/token/info'), security: skipped('/v1/token/security'), pool: skipped('/v1/token/pool_info'),
      normalized: { volume24hUsd: null, trades24h: null, poolAddress: null, poolCreatedAt: null,
        mintRenounced: null, freezeRenounced: null, top10HolderRate: null, devHolderRate: null, projectX: null } };
    for (const key of ['info', 'security', 'pool'] as const) {
      const endpoint = evidence[key].endpoint;
      if (signal.aborted) throw new UpstreamError('cancelled');
      try {
        const data = await this.client.get(endpoint, { chain: 'sol', address: token.address }, signal);
        const row = object(data);
        if (!Object.keys(row).length) throw new UpstreamError('invalid_payload');
        // Security responses may omit identity; their request URL supplies it. Conflicting identities never pass.
        if (row.chain !== undefined && row.chain !== 'sol' || key === 'info' && row.address !== token.address
          || key === 'pool' && row.base_address !== token.address || key === 'security' && row.address !== undefined && row.address !== token.address) {
          throw new UpstreamError('evidence_identity_mismatch');
        }
        evidence[key] = { endpoint, state: 'ready', fetchedAt: new Date().toISOString(), raw: row, errorCode: null };
      } catch (error) {
        if (signal.aborted) throw new UpstreamError('cancelled');
        evidence[key] = { endpoint, state: 'failed', fetchedAt: new Date().toISOString(), raw: null,
          errorCode: error instanceof UpstreamError ? error.code : 'evidence_failed' };
        if (evidenceStopsBatch(evidence)) break;
      }
    }
    const price = object(evidence.info.raw?.price), security = evidence.security.raw ?? {}, pool = evidence.pool.raw ?? {};
    // Current responses use address for the token and pool_address for the pool.
    // Accept the legacy distinct-address shape only when no explicit pool field exists.
    const poolAddress = address(pool.pool_address !== undefined ? pool.pool_address : pool.address);
    const projectX = object(evidence.info.raw?.link).twitter_username;
    evidence.normalized = { volume24hUsd: number(price.volume_24h), trades24h: number(price.swaps_24h),
      poolAddress: poolAddress === token.address ? null : poolAddress, poolCreatedAt: timestamp(pool.creation_timestamp),
      mintRenounced: boolean(security.renounced_mint), freezeRenounced: boolean(security.renounced_freeze_account),
      top10HolderRate: ratio(security.top_10_holder_rate), devHolderRate: developerHoldingRate(evidence),
      projectX: typeof projectX === 'string' && projectX.trim() ? projectX.slice(0, 1000) : null };
    return evidence;
  }
}
