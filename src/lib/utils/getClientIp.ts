import { env } from "@/lib/env";

/**
 * Best-effort client IP extraction.
 *
 * Behaviour:
 *   - If `CLIMAGILE_TRUSTED_PROXY=1` AND a valid `X-Forwarded-For` header is
 *     present, use the first IP in the comma-separated list (the original
 *     client, before the proxy).
 *   - Otherwise fall back to `X-Real-IP` (when present and valid).
 *   - Final fallback is `'0.0.0.0'`.
 *
 * Mirrors the legacy PHP `RateLimiter::getClientIp()` logic. Crucially, the
 * `X-Forwarded-For` branch is **only enabled** when the operator has set
 * `CLIMAGILE_TRUSTED_PROXY=1`. Trusting this header unconditionally would let
 * any client spoof their IP by injecting a header.
 */

// IPv4 (with optional CIDR ignored) — dotted quad, 0-255 per octet.
const IPV4 =
  /^(25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)){3}$/;

// Compressed IPv6 (matches the common "::" and "0:" patterns).
const IPV6 =
  /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:(:[0-9a-fA-F]{1,4}){1,6}|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]+|::(ffff(:0{1,4})?:)?((25[0-5]|(2[0-4]|1?[0-9])?[0-9])\.){3}(25[0-5]|(2[0-4]|1?[0-9])?[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1?[0-9])?[0-9])\.){3}(25[0-5]|(2[0-4]|1?[0-9])?[0-9]))$/;

function isValidIp(s: string): boolean {
  return IPV4.test(s) || IPV6.test(s);
}

/**
 * Returns the client IP, or `'0.0.0.0'` if it cannot be determined or fails
 * validation.
 */
export function getClientIp(headers: Headers): string {
  // 1. Trusted proxy branch (must be explicitly enabled)
  if (env.CLIMAGILE_TRUSTED_PROXY) {
    const xff = headers.get("x-forwarded-for");
    if (xff) {
      const first = xff.split(",")[0]?.trim();
      if (first && isValidIp(first)) return first;
    }
  }

  // 2. X-Real-IP fallback
  const xri = headers.get("x-real-ip");
  if (xri) {
    const trimmed = xri.trim();
    if (isValidIp(trimmed)) return trimmed;
  }

  return "0.0.0.0";
}
