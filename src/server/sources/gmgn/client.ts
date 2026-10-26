import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { object, readRemoteJson, UpstreamError } from '../http.ts';
import { assertEnvelope } from '../normalization.ts';

const paths = ['/v1/market/rank', '/v1/token/info', '/v1/token/security', '/v1/token/pool_info'] as const;
export type GmgnReadPath = (typeof paths)[number];
export interface GmgnClientOptions {
  fetcher?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

/** Shared by all GMGN readers. One request in flight, with conservative pacing. */
export class GmgnClient {
  private key: string;
  private fetcher: typeof fetch;
  private now: () => number;
  private sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  private queue: Promise<unknown> = Promise.resolve();
  private lastStarted = -Infinity;
  retryAt = 0;

  constructor(key: string, options: GmgnClientOptions = {}) {
    this.key = key.trim(); this.fetcher = options.fetcher ?? fetch; this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms, signal) => delay(ms, undefined, { signal }));
  }

  get(path: GmgnReadPath, params: Record<string, string>, signal: AbortSignal): Promise<unknown> {
    const task = this.queue.then(async () => {
      if (signal.aborted) throw new UpstreamError('cancelled');
      if (!paths.includes(path)) throw new UpstreamError('invalid_source_path');
      if (!this.key) throw new UpstreamError('not_configured');
      if (this.now() < this.retryAt) throw new UpstreamError('rate_limited');
      const wait = Math.max(0, this.lastStarted + 1000 - this.now());
      try { if (wait) await this.sleep(wait, signal); }
      catch { throw new UpstreamError('cancelled'); }
      if (signal.aborted) throw new UpstreamError('cancelled');
      this.lastStarted = this.now();
      const query = new URLSearchParams(params);
      query.set('timestamp', String(Math.floor(this.now() / 1000))); query.set('client_id', randomUUID());
      const payload = object(await readRemoteJson(`https://openapi.gmgn.ai${path}?${query}`, {
        fetcher: this.fetcher, signal, headers: { 'X-APIKEY': this.key },
        onHttpError: (status, headers, data) => {
          if (status === 429) { this.cooldown(object(data), headers.get('X-RateLimit-Reset')); throw new UpstreamError('rate_limited'); }
          throw new UpstreamError(status === 401 || status === 403 ? 'unauthorized' : `upstream_http_${status}`);
        },
      }));
      if (payload.code === 429 || payload.code === '429') this.cooldown(payload, null);
      assertEnvelope(payload.code);
      if (!('data' in payload) || payload.data === null) throw new UpstreamError('invalid_payload');
      return payload.data;
    });
    this.queue = task.catch(() => undefined);
    return task;
  }

  private cooldown(payload: Record<string, unknown>, header: string | null): void {
    const seconds = Number(header ?? payload.reset_at);
    const proposed = seconds * 1000;
    this.retryAt = Number.isFinite(proposed) && proposed > this.now() && proposed <= this.now() + 86400000
      ? proposed : this.now() + 60000;
  }
}
