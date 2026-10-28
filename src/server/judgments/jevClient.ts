import { randomUUID } from 'node:crypto';
import { logger as defaultLogger, type Logger } from '../logging/logger.ts';
import { number, object, readRemoteJson, UpstreamError } from '../sources/http.ts';
import { modelId, probability } from '../../shared/judgmentValidation.ts';

export interface JevOptions { fetcher?: typeof fetch; logger?: Logger; now?: () => number; }
export class JevClient {
  readonly configured: boolean;
  private key: string;
  private fetcher: typeof fetch;
  private logger: Logger;
  constructor(key: string, options: JevOptions = {}) {
    this.key = key.trim(); this.configured = !!this.key;
    this.fetcher = options.fetcher ?? fetch; this.logger = options.logger ?? defaultLogger;
  }
  async ask(input: Record<string, unknown>, questions: Record<string, unknown>, questionVersion: string, signal: AbortSignal) {
    if (!this.configured) throw new UpstreamError('judge_not_configured');
    const requestId = randomUUID(), started = Date.now();
    this.logger.log('info', 'jev.request.start', { source: 'Jev', requestId, questionVersion });
    try {
      const payload = object(await readRemoteJson('https://api.typesafe.ai/v1/systemone', {
        fetcher: this.fetcher, signal, maximumBytes: 65536, method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.key}` },
        body: JSON.stringify({ model: 'jev-latest', state: input, questions }),
      }));
      if (!modelId(payload.model)) throw new UpstreamError('invalid_judgment');
      this.logger.log('info', 'jev.request.completed', { source: 'Jev', requestId, questionVersion, durationMs: Date.now() - started });
      return { model: payload.model, answers: object(payload.answers), inputTokens: number(object(payload.usage).input_tokens) };
    } catch (error) {
      this.logger.log('error', 'jev.request.failed', { source: 'Jev', requestId, questionVersion, durationMs: Date.now() - started,
        code: error instanceof UpstreamError ? error.code : 'judgment_failed', networkCode: error instanceof UpstreamError ? error.networkCode : undefined });
      throw error;
    }
  }
}
export function noul(answers: Record<string, unknown>, name: string): number {
  const answer = object(answers[name]);
  if (answer.type !== 'noul' || !probability(answer.noul)) throw new UpstreamError('invalid_judgment');
  return answer.noul;
}
