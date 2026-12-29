export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  retryableStatuses?: number[];
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

const DEFAULT_RETRYABLE_STATUSES = [429, 500, 502, 503, 504];

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const seconds = Number(headerValue.trim());
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    const diff = dateMs - Date.now();
    return diff > 0 ? diff : 0;
  }
  return null;
}

export async function fetchWithRetry(
  url: string,
  fetchImpl: typeof fetch = fetch,
  options: RetryOptions = {}
): Promise<Response> {
  const maxRetries = options.maxRetries ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 250;
  const maxDelayMs = options.maxDelayMs ?? 4000;
  const retryable = new Set(options.retryableStatuses ?? DEFAULT_RETRYABLE_STATUSES);
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;

  let lastResponse: Response | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetchImpl(url);
      if (response.ok || !retryable.has(response.status) || attempt === maxRetries) {
        return response;
      }
      lastResponse = response;
      const retryAfterMs = parseRetryAfterMs(response.headers?.get?.('retry-after') ?? null);
      const expDelay = Math.min(baseDelayMs * Math.pow(2, attempt), maxDelayMs);
      const jitter = Math.round(random() * Math.min(120, expDelay * 0.25));
      const delayMs = retryAfterMs !== null ? Math.min(retryAfterMs, maxDelayMs) : expDelay + jitter;
      await sleep(delayMs);
    } catch (err) {
      lastError = err;
      if (attempt === maxRetries) {
        throw err;
      }
      const expDelay = Math.min(baseDelayMs * Math.pow(2, attempt), maxDelayMs);
      const jitter = Math.round(random() * Math.min(120, expDelay * 0.25));
      await sleep(expDelay + jitter);
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError ?? new Error(`Failed to fetch ${url}`);
}

export async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const limit = Math.max(1, Math.floor(concurrency));
  const results = Array.from<unknown, R>({ length: items.length }, () => undefined as R);
  let nextIndex = 0;

  const runner = async () => {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await worker(items[current], current);
    }
  };

  const workers: Promise<void>[] = [];
  for (let i = 0; i < Math.min(limit, items.length); i++) {
    workers.push(runner());
  }
  await Promise.all(workers);
  return results;
}

export class AsyncValueCache<T> {
  private readonly resolved = new Map<string, T>();
  private readonly inflight = new Map<string, Promise<T>>();

  public get(key: string): T | undefined {
    return this.resolved.get(key);
  }

  public has(key: string): boolean {
    return this.resolved.has(key);
  }

  public async getOrLoad(key: string, loader: () => Promise<T>): Promise<T> {
    if (this.resolved.has(key)) {
      return this.resolved.get(key)!;
    }
    const pending = this.inflight.get(key);
    if (pending) {
      return pending;
    }
    const promise = loader()
      .then((value) => {
        this.resolved.set(key, value);
        this.inflight.delete(key);
        return value;
      })
      .catch((err) => {
        this.inflight.delete(key);
        throw err;
      });
    this.inflight.set(key, promise);
    return promise;
  }

  public clear(): void {
    this.resolved.clear();
    this.inflight.clear();
  }
}
