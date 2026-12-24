export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
  ) {}

  private prune(key: string, now: number): number[] {
    const cutoff = now - this.windowMs;
    const prev = this.hits.get(key) ?? [];
    const recent = prev.filter((ts) => ts > cutoff);
    this.hits.set(key, recent);
    return recent;
  }

  public isLimited(key: string): { limited: boolean; retryAfterSec: number } {
    const now = Date.now();
    const recent = this.prune(key, now);
    if (recent.length >= this.maxRequests) {
      const oldest = recent[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      return { limited: true, retryAfterSec };
    }
    return { limited: false, retryAfterSec: 0 };
  }

  public record(key: string): void {
    const now = Date.now();
    const recent = this.prune(key, now);
    recent.push(now);
    this.hits.set(key, recent);
  }

  public check(key: string): { allowed: boolean; remaining: number; retryAfterSec: number } {
    const status = this.isLimited(key);
    if (status.limited) {
      return { allowed: false, remaining: 0, retryAfterSec: status.retryAfterSec };
    }
    this.record(key);
    const count = (this.hits.get(key) ?? []).length;
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - count),
      retryAfterSec: 0,
    };
  }
}
