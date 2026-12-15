/** Token bucket per key, in memory. Good enough for one process. */
export class RateLimiter {
  private buckets = new Map<string, { tokens: number; at: number }>();
  constructor(
    private readonly burst: number,
    private readonly refillMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  take(key: string): boolean {
    const t = this.now();
    const b = this.buckets.get(key) ?? { tokens: this.burst, at: t };
    b.tokens = Math.min(this.burst, b.tokens + (t - b.at) / this.refillMs);
    b.at = t;
    this.buckets.set(key, b);
    if (this.buckets.size > 10_000) this.sweep(t);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  private sweep(t: number) {
    for (const [k, b] of this.buckets) if (t - b.at > this.burst * this.refillMs) this.buckets.delete(k);
  }
}

/**
 * Venue Wi-Fi puts many phones behind one IP, so the tight limit is per device
 * (IP + an anonymous id the page keeps in localStorage), with a looser per-IP
 * cap as a backstop against someone clearing storage in a loop.
 */
export function createSubmissionLimiter(now: () => number = Date.now) {
  const perDevice = new RateLimiter(3, 10_000, now);
  const perIp = new RateLimiter(30, 1_000, now);
  return (ip: string, clientId: string | undefined) => perIp.take(ip) && perDevice.take(`${ip}|${clientId ?? ""}`);
}
