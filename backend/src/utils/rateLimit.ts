import type { Request, Response, NextFunction } from 'express';
import { formatApiError, type Language } from '@savali/shared';

export type RateLimitGroup = 'auth' | 'qrVerify' | 'customerWrite';

interface WindowEntry {
  timestamps: number[];
}

interface LockoutEntry {
  failures: number[];
  lockedUntil: number;
}

export function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function getPreferredLanguage(req: Request): Language {
  const langParam =
    (typeof req.query.lang === 'string' ? req.query.lang : undefined) ||
    (typeof req.headers['x-lang'] === 'string' ? req.headers['x-lang'] : undefined) ||
    (typeof req.headers['accept-language'] === 'string'
      ? req.headers['accept-language']
      : undefined);

  if (langParam && langParam.toLowerCase().startsWith('mr')) {
    return 'mr';
  }
  return 'en';
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, WindowEntry>();
  private readonly pinFailures = new Map<string, LockoutEntry>();
  private readonly rateLimitMaxOverride: number | null;
  private readonly maxTrackedKeys = 10000;

  constructor(rateLimitMaxOverride: number | null = null) {
    this.rateLimitMaxOverride = rateLimitMaxOverride;
  }

  private pruneMapIfNeeded<T>(map: Map<string, T>): void {
    if (map.size <= this.maxTrackedKeys) return;
    const keysToDelete = Math.floor(map.size / 4);
    let count = 0;
    for (const key of map.keys()) {
      map.delete(key);
      count++;
      if (count >= keysToDelete) break;
    }
  }

  check(
    key: string,
    defaultMax: number,
    windowMs: number,
    now = Date.now(),
  ): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
    const limit = this.rateLimitMaxOverride ?? defaultMax;
    const cutoff = now - windowMs;
    const entry = this.buckets.get(key) ?? { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);

    if (entry.timestamps.length >= limit) {
      const oldest = entry.timestamps[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      this.buckets.set(key, entry);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    entry.timestamps.push(now);
    this.buckets.set(key, entry);
    this.pruneMapIfNeeded(this.buckets);
    return {
      allowed: true,
      remaining: Math.max(0, limit - entry.timestamps.length),
      retryAfterSeconds: 0,
    };
  }

  middleware(group: RateLimitGroup, defaultMax: number, windowMs = 5 * 60 * 1000) {
    return (req: Request, res: Response, next: NextFunction): void => {
      const ip = getClientIp(req);
      const key = `${group}:${ip}`;
      const result = this.check(key, defaultMax, windowMs);
      if (!result.allowed) {
        res.setHeader('Retry-After', String(result.retryAfterSeconds));
        res
          .status(429)
          .json(
            formatApiError(
              'RATE_LIMITED',
              { group, retryAfterSeconds: result.retryAfterSeconds },
              getPreferredLanguage(req),
            ),
          );
        return;
      }
      next();
    };
  }

  isPinLocked(ip: string, qrScope: string, now = Date.now()): { locked: boolean; retryAfterSeconds: number } {
    const key = `pin:${ip}:${qrScope}`;
    const entry = this.pinFailures.get(key);
    if (!entry) return { locked: false, retryAfterSeconds: 0 };

    if (entry.lockedUntil > now) {
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
      };
    }

    // Lock expired
    if (entry.lockedUntil > 0 && entry.lockedUntil <= now) {
      this.pinFailures.delete(key);
    }
    return { locked: false, retryAfterSeconds: 0 };
  }

  recordPinFailure(
    ip: string,
    qrScope: string,
    maxAttempts = 5,
    windowMs = 5 * 60 * 1000,
    now = Date.now(),
  ): { locked: boolean; attemptsRemaining: number; retryAfterSeconds: number } {
    const key = `pin:${ip}:${qrScope}`;
    const cutoff = now - windowMs;
    const entry = this.pinFailures.get(key) ?? { failures: [], lockedUntil: 0 };
    entry.failures = entry.failures.filter((ts) => ts > cutoff);
    entry.failures.push(now);

    if (entry.failures.length >= maxAttempts) {
      entry.lockedUntil = now + windowMs;
      this.pinFailures.set(key, entry);
      this.pruneMapIfNeeded(this.pinFailures);
      return {
        locked: true,
        attemptsRemaining: 0,
        retryAfterSeconds: Math.ceil(windowMs / 1000),
      };
    }

    this.pinFailures.set(key, entry);
    this.pruneMapIfNeeded(this.pinFailures);
    return {
      locked: false,
      attemptsRemaining: Math.max(0, maxAttempts - entry.failures.length),
      retryAfterSeconds: 0,
    };
  }

  clearPinFailures(ip: string, qrScope: string): void {
    this.pinFailures.delete(`pin:${ip}:${qrScope}`);
  }

  reset(): void {
    this.buckets.clear();
    this.pinFailures.clear();
  }
}
