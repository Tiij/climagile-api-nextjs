import { sql, eq, and, gt } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { rateLimit, rateLimitBackoff } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/utils/getClientIp";

/**
 * rate-limit.ts — per-(ip, endpoint, minute) counter with exponential backoff.
 *
 * Algorithm (mirrors legacy `lib/RateLimiter.php`):
 *   1. If a `rate_limit_backoff` row exists for the (ip, endpoint) with
 *      `blocked_until > now`, reject immediately.
 *   2. Otherwise UPSERT the (ip, endpoint, windowStart) counter with
 *      `request_count = request_count + 1`.
 *   3. If the new count exceeds `maxPerMinute`, compute the next backoff
 *      (2^backoff_count minutes, capped at 2^5 = 32 min) and UPSERT the
 *      backoff row.
 *   4. On any DB error: fail-closed in prod, fail-open in dev/test.
 */

const MAX_BACKOFF = 5; // 2^5 = 32 minutes

export interface RateLimitResult {
  allowed: boolean;
  /** Seconds until the client may retry. Undefined when `allowed === true`. */
  retryAfter?: number;
  /** True when this call incremented the counter. Useful for metrics. */
  counted?: boolean;
}

/**
 * Read the per-endpoint max-per-minute cap from env.
 * Env var name: `CLIMAGILE_RATE_LIMIT_<ENDPOINT>` (uppercase).
 * Falls back to 5.
 */
function getDefaultMaxPerMinute(endpoint: string): number {
  const envName = `CLIMAGILE_RATE_LIMIT_${endpoint.toUpperCase()}`;
  const raw = process.env[envName];
  if (!raw) return 5;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : 5;
}

function maxPerMinuteFor(endpoint: string, override?: number): number {
  if (override !== undefined) return override;
  return getDefaultMaxPerMinute(endpoint);
}

/**
 * Returns the start of the current minute (epoch seconds, floored to 60s).
 */
function currentWindowStartSeconds(): number {
  return Math.floor(Date.now() / 60_000) * 60;
}

/**
 * Check (and atomically increment) the rate-limit counter for the current
 * client IP and endpoint.
 */
export async function checkRateLimit(
  endpoint: string,
  maxPerMinute?: number,
  headers?: Headers,
): Promise<RateLimitResult> {
  const cap = maxPerMinuteFor(endpoint, maxPerMinute);
  const ip = getClientIp(headers ?? new Headers());
  const now = new Date();
  const windowStart = new Date(currentWindowStartSeconds() * 1000);

  try {
    // 1. Check active backoff window
    const backoffRows = await db
      .select({
        blockedUntil: rateLimitBackoff.blockedUntil,
      })
      .from(rateLimitBackoff)
      .where(
        and(
          eq(rateLimitBackoff.ip, ip),
          eq(rateLimitBackoff.endpoint, endpoint),
          gt(rateLimitBackoff.blockedUntil, now),
        ),
      )
      .limit(1);

    if (backoffRows.length > 0) {
      const blockedUntil = backoffRows[0]!.blockedUntil;
      const retryAfter = Math.max(
        1,
        Math.ceil((blockedUntil.getTime() - now.getTime()) / 1000),
      );
      logger.warn(
        { event: "rate_limit_blocked", endpoint, ip, blocked_until: blockedUntil.toISOString() },
        "rate limit: client currently in backoff window",
      );
      return { allowed: false, retryAfter };
    }

    // 2. Increment counter atomically.
    // MySQL-only: INSERT ... ON DUPLICATE KEY UPDATE
    // We express this as two queries that Drizzle composes:
    //   a) insert with request_count = 1, ignoring on conflict
    //   b) update request_count = request_count + 1 where the row exists
    // The combination is the standard Drizzle pattern for MySQL upsert.
    // (Avoiding a raw `.execute(sql\`...\`)` keeps the API typed.)
    await db
      .insert(rateLimit)
      .values({
        ip,
        endpoint,
        windowStart,
        requestCount: 1,
      })
      .onDuplicateKeyUpdate({
        set: {
          requestCount: sql`${rateLimit.requestCount} + 1`,
        },
      });

    // 3. Read the new count
    const rows = await db
      .select({ requestCount: rateLimit.requestCount })
      .from(rateLimit)
      .where(
        and(
          eq(rateLimit.ip, ip),
          eq(rateLimit.endpoint, endpoint),
          eq(rateLimit.windowStart, windowStart),
        ),
      )
      .limit(1);

    const count = rows[0]?.requestCount ?? 0;

    if (count <= cap) {
      return { allowed: true, counted: true };
    }

    // 4. Over limit: schedule exponential backoff
    const existing = await db
      .select({ backoffCount: rateLimitBackoff.backoffCount })
      .from(rateLimitBackoff)
      .where(
        and(
          eq(rateLimitBackoff.ip, ip),
          eq(rateLimitBackoff.endpoint, endpoint),
        ),
      )
      .limit(1);

    const prev = existing[0]?.backoffCount ?? 0;
    const newBackoffCount = Math.min(prev + 1, MAX_BACKOFF);
    const blockedMinutes = Math.pow(2, newBackoffCount);
    const blockedUntil = new Date(now.getTime() + blockedMinutes * 60_000);

    await db
      .insert(rateLimitBackoff)
      .values({
        ip,
        endpoint,
        backoffCount: newBackoffCount,
        blockedUntil,
        updatedAt: now,
      })
      .onDuplicateKeyUpdate({
        set: {
          backoffCount: newBackoffCount,
          blockedUntil,
          updatedAt: now,
        },
      });

    logger.warn(
      {
        event: "rate_limit_exceeded",
        endpoint,
        ip,
        count,
        limit: cap,
        backoff_count: newBackoffCount,
        blocked_until: blockedUntil.toISOString(),
      },
      "rate limit: threshold exceeded, scheduling backoff",
    );

    return { allowed: false, retryAfter: 60 };
  } catch (err) {
    // DB error: fail-closed in prod, fail-open in dev/test
    logger.error(
      {
        event: "rate_limit_db_error",
        endpoint,
        ip,
        error: err instanceof Error ? err.message : String(err),
      },
      "rate limit: database error",
    );

    if (env.CLIMAGILE_ENV === "prod") {
      logger.fatal(
        { event: "rate_limit_fail_closed", endpoint, ip },
        "rate limit: failing CLOSED (rejecting request) in prod",
      );
      return { allowed: false, retryAfter: 60 };
    }

    return { allowed: true };
  }
}

// Re-export the SQL helpers in case downstream code wants to compose them.
export const _internal = { sql, eq, and, gt };
export type { SQL };
