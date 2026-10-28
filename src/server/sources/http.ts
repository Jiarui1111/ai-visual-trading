export class UpstreamError extends Error {
  code: string;
  networkCode?: string;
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
    let payload: unknown;
    try {
      payload = await readPayload(response, options.maximumBytes ?? 2 * 1024 * 1024);
    } catch (error) {
      // HTTP status remains authoritative even when the error body is absent or unreadable.
      // External cancellation is still classified by the outer catch.
      if (!signal.aborted && !response.ok) options.onHttpError?.(response.status, response.headers, null);
      throw error;
    }
    if (!response.ok) {
      options.onHttpError?.(response.status, response.headers, payload);
      throw new UpstreamError(`upstream_http_${response.status}`);
    }
    return payload;
  } catch (error) {
    if (error instanceof UpstreamError) throw error;
    const failure = new UpstreamError(options.signal?.aborted ? 'cancelled' : controller.signal.aborted ? 'timeout' : 'network_unavailable');
    failure.networkCode = networkCode(error);
    throw failure;
  } finally {
    clearTimeout(timeout);
  }
}

async function readPayload(response: Response, maximumBytes: number): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new UpstreamError('invalid_payload');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maximumBytes) throw new UpstreamError('response_too_large');
      chunks.push(chunk.value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown; }
  catch { throw new UpstreamError('invalid_payload'); }
}

// Only known runtime codes are retained. Error messages can include credential-bearing URLs.
function networkCode(error: unknown, depth = 0): string | undefined {
  if (depth > 4 || !error || typeof error !== 'object') return undefined;
  const value = error as { code?: unknown; cause?: unknown; errors?: unknown[] };
  const known = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH',
    'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET', 'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN', 'ERR_TLS_CERT_ALTNAME_INVALID'];
  if (typeof value.code === 'string' && known.includes(value.code)) return value.code;
  return networkCode(value.cause, depth + 1) ?? value.errors?.slice(0, 4).map((item) => networkCode(item, depth + 1)).find(Boolean);
}
