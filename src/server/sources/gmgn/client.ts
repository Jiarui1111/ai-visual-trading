import { logger as defaultLogger, type Logger } from '../../logging/logger.ts';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { object, readRemoteJson, UpstreamError } from '../http.ts';
import { assertEnvelope } from '../normalization.ts';

const paths = ['/v1/market/rank', '/v1/token/info', '/v1/token/security', '/v1/token/pool_info'] as const;
export type GmgnReadPath = (typeof paths)[number];
export interface GmgnClientOptions {
  fetcher?: typeof fetch;
  logger?: Logger;
  now?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

/** Shared by all GMGN readers. One request in flight, with conservative pacing. */
export class GmgnClient {
  private key: string;
  private logger: Logger;
  private fetcher: typeof fetch;
  private now: () => number;
  private sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  private queue: Promise<unknown> = Promise.resolve();
  private lastStarted = -Infinity;
  retryAt = 0;

  constructor(key: string, options: GmgnClientOptions = {}) {
    this.logger = options.logger ?? defaultLogger;
    this.key = key.trim(); this.fetcher = options.fetcher ?? fetch; this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms, signal) => delay(ms, undefined, { signal }));
  }

  get(path: GmgnReadPath, params: Record<string, string>, signal: AbortSignal): Promise<unknown> {
    const task = this.queue.then(async () => {
      const requestId = randomUUID();
      let startedAt = this.now(), sent = false, httpStatus: number | undefined;
      try {
        if (signal.aborted) throw new UpstreamError('cancelled');
        if (!paths.includes(path)) throw new UpstreamError('invalid_source_path');
        if (!this.key) throw new UpstreamError('not_configured');
        if (this.now() < this.retryAt) throw new UpstreamError('rate_limited');
        const wait = Math.max(0, this.lastStarted + 1000 - this.now());
        try { if (wait) await this.sleep(wait, signal); }
        catch { throw new UpstreamError('cancelled'); }
        if (signal.aborted) throw new UpstreamError('cancelled');
        this.lastStarted = this.now(); startedAt = this.now(); sent = true;
        this.logger.log('info', 'gmgn.request.start', { source: 'GMGN', requestId, path });
        const query = new URLSearchParams(params);
        query.set('timestamp', String(Math.floor(this.now() / 1000))); query.set('client_id', randomUUID());
        let payload = object(await readRemoteJson(`https://openapi.gmgn.ai${path}?${query}`, {
          fetcher: async (url, init) => { const response = await this.fetcher(url, init); httpStatus = response.status; return response; }, signal, headers: { 'X-APIKEY': this.key },
          onHttpError: (status, headers, data) => {
            if (status === 429) { this.cooldown(object(data), headers.get('X-RateLimit-Reset')); throw new UpstreamError('rate_limited'); }
            throw new UpstreamError(status === 401 || status === 403 ? 'unauthorized' : `upstream_http_${status}`);
          },
        }));
        // Some live routes wrap their business envelope inside the gateway envelope.
        for (let depth = 0; depth < 3; depth++) {
          if (payload.code === 429 || payload.code === '429') this.cooldown(payload, null);
          assertEnvelope(payload.code);
          if (!('data' in payload) || payload.data === null) throw new UpstreamError('invalid_payload');
          const nested = object(payload.data);
          if (!Object.hasOwn(nested, 'code')) {
            this.logger.log('info', 'gmgn.request.completed', { source: 'GMGN', requestId, path, httpStatus, durationMs: this.now() - startedAt });
            return payload.data;
          }
          payload = nested;
        }
        throw new UpstreamError('invalid_payload');
      } catch (error) {
        const code = error instanceof UpstreamError ? error.code : 'request_failed';
        this.logger.log(code === 'cancelled' || code === 'not_configured' || code === 'rate_limited' ? 'warn' : 'error', 'gmgn.request.failed', {
          source: 'GMGN', requestId, path, code, sent, httpStatus, durationMs: this.now() - startedAt,
          networkCode: error instanceof UpstreamError ? error.networkCode : undefined,
          ...(code === 'rate_limited' && this.retryAt ? { retryAt: new Date(this.retryAt).toISOString() } : {}),
        });
        throw error;
      }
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
