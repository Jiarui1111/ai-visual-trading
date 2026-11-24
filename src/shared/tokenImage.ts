const MAX_IMAGE_URL_LENGTH = 2048;

/** Accept only HTTPS image URLs served from GMGN's own domain tree. */
export function safeGmgnImageUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_IMAGE_URL_LENGTH || value.trim() !== value) return undefined;
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash
      || !(hostname === 'gmgn.ai' || hostname.endsWith('.gmgn.ai'))) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

export function hasValidOptionalGmgnImageUrl(value: Record<string, unknown>): boolean {
  return value.imageUrl === undefined || safeGmgnImageUrl(value.imageUrl) === value.imageUrl;
}
