/**
 * Slows down password and family-code guessing: after too many failures from the same
 * place (an IP address, or one nickname), further tries are refused for a while.
 *
 * Kept in memory: fine for one small server. It resets if the server restarts, which
 * on Render's free tier happens after it sleeps; that's acceptable for a family site.
 */
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly maxFailures: number,
    private readonly windowMs: number,
  ) {}

  /** True if this key has used up its tries for now. */
  isBlocked(key: string, now = Date.now()): boolean {
    const entry = this.hits.get(key);
    if (!entry) return false;
    if (entry.resetAt <= now) {
      this.hits.delete(key);
      return false;
    }
    return entry.count >= this.maxFailures;
  }

  recordFailure(key: string, now = Date.now()): void {
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
    } else {
      entry.count += 1;
    }
    this.prune(now);
  }

  /** A success clears the slate (e.g. you finally typed the right password). */
  reset(key: string): void {
    this.hits.delete(key);
  }

  /** Keep memory small: drop expired entries now and then. */
  private prune(now: number): void {
    if (this.hits.size < 1000) return;
    for (const [key, entry] of this.hits) if (entry.resetAt <= now) this.hits.delete(key);
  }
}
