import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * hmac.ts — HMAC signature verification (server-side, Stripe-compatible format).
 *
 * Format of the `X-Climagile-Signature` header:
 *     t=<unix_timestamp>,v1=<hex_sha256>
 *
 * The signed payload is `<unix_timestamp>.<raw_request_body>` (the same body
 * the route handler will see when it calls `await request.text()`).
 *
 * Mirrors the legacy PHP `lib/Hmac.php`:
 *   - constant-time comparison via `crypto.timingSafeEqual`
 *   - timestamp window enforced against the configured tolerance
 *   - strict format validation (digits only for `t`, 64 hex chars for `v1`)
 *
 * Server-side: this module imports `node:crypto` (NOT Web Crypto), so it must
 * only be called from route handlers running in the Node.js runtime.
 */

const HEX_V1 = /^[a-f0-9]{64}$/;

/** A successfully parsed signature header. */
export interface ParsedSignature {
  /** Unix timestamp (seconds). */
  t: number;
  /** Lowercase hex SHA-256 HMAC tag (64 chars). */
  v1: string;
}

/** Result of {@link verifyHmac}. */
export type VerifyResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "malformed_signature"
        | "timestamp_out_of_range"
        | "invalid_signature";
    };

/**
 * Sign a raw body with the given secret. Returns a header value suitable
 * for the `X-Climagile-Signature` HTTP header.
 *
 * @param secret       Shared secret (>= 32 chars in prod)
 * @param rawBody      Exact bytes of the request body as a UTF-8 string
 * @param timestamp    Optional override; defaults to `floor(Date.now()/1000)`
 */
export function signHmac(
  secret: string,
  rawBody: string,
  timestamp?: number,
): string {
  const ts = timestamp ?? Math.floor(Date.now() / 1000);
  const signedPayload = `${ts}.${rawBody}`;
  const sig = createHmac("sha256", secret).update(signedPayload).digest("hex");
  return `t=${ts},v1=${sig}`;
}

/**
 * Parse a `X-Climagile-Signature` header value.
 *
 * Returns `null` if the header does not match `t=<digits>,v1=<64hex>`.
 * Extra segments are tolerated but ignored (forward-compat: future versions
 * may add `v2=...`).
 */
export function parseSignatureHeader(header: string): ParsedSignature | null {
  if (typeof header !== "string" || header.length === 0) return null;

  const parts: Record<string, string> = {};
  for (const segment of header.split(",")) {
    const kv = segment.split("=");
    if (kv.length !== 2) return null;
    const key = kv[0]!.trim();
    const value = kv[1]!.trim();
    if (key.length === 0 || value.length === 0) return null;
    parts[key] = value;
  }

  const tStr = parts["t"];
  const v1 = parts["v1"];
  if (tStr === undefined || v1 === undefined) return null;

  if (!/^\d+$/.test(tStr)) return null;
  if (!HEX_V1.test(v1)) return null;

  return { t: Number(tStr), v1: v1.toLowerCase() };
}

/**
 * Verify a request's HMAC signature in constant time.
 *
 * Steps:
 *   1. Parse the header (reject if malformed).
 *   2. Check the timestamp is within +/- `toleranceSeconds` of `now`
 *      (anti-replay window).
 *   3. Recompute the expected signature and compare with `timingSafeEqual`.
 */
export function verifyHmac(
  secret: string,
  rawBody: string,
  signatureHeader: string,
  toleranceSeconds: number,
  now: number = Math.floor(Date.now() / 1000),
): VerifyResult {
  const parsed = parseSignatureHeader(signatureHeader);
  if (parsed === null) {
    return { ok: false, reason: "malformed_signature" };
  }

  if (Math.abs(now - parsed.t) > toleranceSeconds) {
    return { ok: false, reason: "timestamp_out_of_range" };
  }

  const signedPayload = `${parsed.t}.${rawBody}`;
  const expected = createHmac("sha256", secret)
    .update(signedPayload)
    .digest("hex");

  // Both buffers are guaranteed to be 32 bytes (64 hex chars) at this point.
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(parsed.v1, "hex");

  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: "invalid_signature" };
  }

  return { ok: true };
}
