export class UpstreamError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

export function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function number(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export async function readRemoteJson(url: string, options: {
  fetcher?: typeof fetch; signal?: AbortSignal; timeoutMs?: number; maximumBytes?: number;
  method?: string; headers?: Record<string, string>; body?: string;
  onHttpError?: (status: number, headers: Headers, payload: unknown) => void;
} = {}): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
  const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;
  try {
    const response = await (options.fetcher ?? fetch)(url, { method: options.method ?? 'GET', headers: {
      Accept: 'application/json', ...options.headers,
    }, body: options.body, signal, redirect: 'error' });
    if (!response.ok && !options.onHttpError) {
      await response.body?.cancel();
      throw new UpstreamError(response.status === 429 ? 'rate_limited'
        : response.status === 401 || response.status === 403 ? 'unauthorized'
        : response.status === 451 ? 'region_restricted' : `upstream_http_${response.status}`);
    }
    const reader = response.body?.getReader();
    if (!reader) throw new UpstreamError('invalid_payload');
    const maximum = options.maximumBytes ?? 2 * 1024 * 1024;
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > maximum) throw new UpstreamError('response_too_large');
        chunks.push(chunk.value);
      }
    } finally {
      await reader.cancel();
    }
    let payload: unknown;
    try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch {
      if (!response.ok) options.onHttpError?.(response.status, response.headers, null);
      throw new UpstreamError('invalid_payload');
    }
    if (!response.ok) {
      options.onHttpError?.(response.status, response.headers, payload);
      throw new UpstreamError(`upstream_http_${response.status}`);
    }
    return payload;
  } catch (error) {
    if (error instanceof UpstreamError) throw error;
    throw new UpstreamError(options.signal?.aborted ? 'cancelled' : controller.signal.aborted ? 'timeout' : 'network_unavailable');
  } finally {
    clearTimeout(timeout);
  }
}
