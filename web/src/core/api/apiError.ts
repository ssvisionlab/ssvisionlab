export interface KernelErrorMeta {
  status?: number;
  isRateLimited?: boolean;
  isChallenge?: boolean;
  isOffline?: boolean;
}

export class KernelUnavailableError extends Error {
  public readonly status?: number;
  public readonly isRateLimited: boolean;
  public readonly isChallenge: boolean;
  public readonly isOffline: boolean;

  constructor(message: string, meta: KernelErrorMeta = {}) {
    super(message);
    this.name = 'KernelUnavailableError';
    this.status = meta.status;
    this.isRateLimited = Boolean(meta.isRateLimited);
    this.isChallenge = Boolean(meta.isChallenge);
    this.isOffline = meta.isOffline !== undefined ? meta.isOffline : true;
  }
}

export function isHtmlOrCloudflareChallenge(
  rawBody: string,
  contentType?: string | null
): boolean {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('text/html')) return true;
  const sample = rawBody.slice(0, 1500).toLowerCase();
  return (
    sample.includes('<!doctype html') ||
    sample.includes('<html') ||
    sample.includes('just a moment...') ||
    sample.includes('cf_chl_opt') ||
    sample.includes('/cdn-cgi/challenge-platform')
  );
}

export function formatCleanApiError(
  status: number,
  statusText: string,
  rawBody: string,
  contentType?: string | null
): {
  message: string;
  isRateLimited: boolean;
  isChallenge: boolean;
  isOffline: boolean;
} {
  const trimmed = (rawBody || '').trim();
  const lower = trimmed.toLowerCase();

  if (status === 429 || lower === 'too many requests' || lower.includes('too many requests')) {
    return {
      message: 'Remote server rate-limited (HTTP 429 Too Many Requests)',
      isRateLimited: true,
      isChallenge: false,
      isOffline: true,
    };
  }

  if (isHtmlOrCloudflareChallenge(trimmed, contentType)) {
    const isClientStatus = status === 400 || status === 403 || status === 404;
    const isCf =
      lower.includes('just a moment') ||
      lower.includes('cf_chl_opt') ||
      lower.includes('challenge-platform') ||
      lower.includes('cloudflare');
    return {
      message: isCf
        ? `Remote server blocked by Cloudflare protection (HTTP ${status || 403})`
        : isClientStatus
          ? `API Error: ${status} ${statusText || 'Request failed'}`.trim()
          : `Remote server returned an HTML error page (HTTP ${status || 502})`,
      isRateLimited: false,
      isChallenge: isCf,
      // Never mark 400/403/404 as offline — only genuine upstream/rate-limit outages trip cooldown
      isOffline: !isClientStatus,
    };
  }

  if (status === 502 || status === 503 || status === 504) {
    return {
      message: `Remote server unavailable (HTTP ${status})`,
      isRateLimited: false,
      isChallenge: false,
      isOffline: true,
    };
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      const extracted = parsed?.error || parsed?.message || parsed?.detail;
      if (typeof extracted === 'string' && extracted.trim()) {
        return {
          message: extracted.trim().slice(0, 220),
          isRateLimited: false,
          isChallenge: false,
          isOffline: status >= 500,
        };
      }
    } catch {
      // Fall through to plain-text handling
    }
  }

  if (trimmed) {
    return {
      message: trimmed.replace(/\s+/g, ' ').slice(0, 220),
      isRateLimited: false,
      isChallenge: false,
      isOffline: status >= 500,
    };
  }

  return {
    message: `API Error: ${status} ${statusText || 'Request failed'}`.trim(),
    isRateLimited: false,
    isChallenge: false,
    isOffline: status >= 500,
  };
}

export function isKernelUnavailableError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof KernelUnavailableError) return err.isOffline;
  const msg = String((err as { message?: unknown })?.message ?? err).toLowerCase();
  return (
    err instanceof TypeError ||
    msg.includes('engineering kernel offline') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('rate-limited') ||
    msg.includes('too many requests') ||
    msg.includes('cloudflare') ||
    msg.includes('cooling down') ||
    msg.includes('upstream backend unavailable') ||
    msg.includes('timed out') ||
    msg.includes('http 429') ||
    msg.includes('http 502') ||
    msg.includes('http 503') ||
    msg.includes('http 504') ||
    msg.includes('<!doctype')
  );
}
