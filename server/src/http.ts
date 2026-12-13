import { setTimeout as delay } from "node:timers/promises";

/**
 * Sliding-window rate limiter for government API calls.
 * The official limit is 4 requests per minute per category and requests are
 * shared by every backend instance, so all upstream calls go through this.
 */
class SlidingWindowLimiter {
  private hits: number[] = [];

  constructor(private readonly limit: number, private readonly windowMs = 60_000) {}

  async acquire(): Promise<void> {
    for (;;) {
      const now = Date.now();
      this.hits = this.hits.filter((at) => now - at < this.windowMs);
      if (this.hits.length < this.limit) {
        this.hits.push(now);
        return;
      }
      const waitMs = this.windowMs - (now - this.hits[0]) + 50;
      await delay(waitMs);
    }
  }
}

export const staticLimiter = new SlidingWindowLimiter(4);
export const realtimeLimiter = new SlidingWindowLimiter(4);

export interface FetchBinaryOptions {
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
  /** Called before every HTTP attempt so retries still respect the rate limit. */
  onAttempt?: () => Promise<void> | void;
}

export class UpstreamError extends Error {
  constructor(
    message: string,
    readonly statusCode?: number
  ) {
    super(message);
    this.name = "UpstreamError";
  }
}

export async function fetchBinary(url: string, options: FetchBinaryOptions = {}): Promise<Buffer> {
  const { timeoutMs = 90_000, retries = 2 } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (options.onAttempt) await options.onAttempt();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          "User-Agent": "JomNaikLive/1.0 (open-data transit client; data.gov.my)",
          Accept: "*/*",
          ...options.headers,
        },
      });
      if (!response.ok) {
        // 4xx responses other than 429 are not worth retrying.
        if (response.status !== 429 && response.status < 500) {
          throw new UpstreamError(`Upstream returned HTTP ${response.status}`, response.status);
        }
        throw new UpstreamError(`Upstream returned HTTP ${response.status}`, response.status);
      }
      const arrayBuffer = await response.arrayBuffer();
      return Buffer.from(arrayBuffer);
    } catch (error) {
      lastError = error;
      if (error instanceof UpstreamError && error.statusCode && error.statusCode < 500 && error.statusCode !== 429) {
        break;
      }
      if (attempt < retries) await delay(1500 * 2 ** attempt);
    } finally {
      clearTimeout(timer);
    }
  }

  const reason = lastError instanceof Error ? lastError.message : String(lastError);
  throw new UpstreamError(`Failed to fetch ${url}: ${reason}`);
}
