import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";

/**
 * api-helpers.ts — small request/response utilities used by every route handler.
 *
 * Conventions:
 *   - Successful responses are wrapped as `{ ok: true, ...data }`.
 *   - Error responses are wrapped as `{ ok: false, error: <code>, message, ...extra }`.
 *   - JSON content-type is always `application/json; charset=utf-8`.
 *   - All responses include a `X-Request-ID` header for correlation.
 *
 * Mirrors the response shape used by the legacy PHP endpoints.
 */

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };

/**
 * Build a JSON error response. `extra` is merged into the body after
 * `error` and `message` (e.g. `{ field: "email" }` for validation errors).
 */
export function jsonError(
  status: number,
  code: string,
  message: string,
  extra?: Record<string, unknown>,
  correlationId?: string,
): Response {
  const body: Record<string, unknown> = {
    ok: false,
    error: code,
    message,
  };
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      body[k] = v;
    }
  }
  const headers = new Headers(JSON_HEADERS);
  if (correlationId) headers.set("X-Request-ID", correlationId);
  return new NextResponse(JSON.stringify(body), { status, headers });
}

/**
 * Build a JSON success response. The returned body is
 * `{ ok: true, ...data }`.
 */
export function jsonOk(
  data: Record<string, unknown>,
  status: number = 200,
  correlationId?: string,
): Response {
  const body = { ok: true, ...data };
  const headers = new Headers(JSON_HEADERS);
  if (correlationId) headers.set("X-Request-ID", correlationId);
  return new NextResponse(JSON.stringify(body), { status, headers });
}

export type ReadRawBodyResult =
  | { ok: true; raw: string }
  | { ok: false; error: Response };

/**
 * Read the raw request body as a UTF-8 string, enforcing a max size.
 *
 * The `Content-Length` header is trusted only as an early-rejection hint;
 * the *actual* length of the consumed text is what gates the response.
 */
export async function readRawBody(
  request: Request,
  maxSize: number,
  correlationId?: string,
): Promise<ReadRawBodyResult> {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const n = Number.parseInt(declared, 10);
    if (Number.isFinite(n) && n > maxSize) {
      return {
        ok: false,
        error: jsonError(
          413,
          "payload_too_large",
          `Request body exceeds ${maxSize} bytes`,
          { max_size: maxSize, declared: n },
          correlationId,
        ),
      };
    }
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return {
      ok: false,
      error: jsonError(
        400,
        "body_unreadable",
        "Failed to read request body",
        undefined,
        correlationId,
      ),
    };
  }

  if (raw.length > maxSize) {
    return {
      ok: false,
      error: jsonError(
        413,
        "payload_too_large",
        `Request body exceeds ${maxSize} bytes`,
        { max_size: maxSize, actual: raw.length },
        correlationId,
      ),
    };
  }

  return { ok: true, raw };
}

/**
 * Extract or generate a request-correlation ID. Looks at `X-Request-ID`
 * first (so an upstream gateway can propagate one), then falls back to
 * a random 16-byte hex string.
 */
export function getCorrelationId(request: Request): string {
  const fromHeader = request.headers.get("x-request-id");
  if (fromHeader && fromHeader.length > 0 && fromHeader.length <= 128) {
    // Only allow printable ASCII to avoid log injection.
    if (/^[\x20-\x7e]+$/.test(fromHeader)) return fromHeader;
  }
  return randomBytes(16).toString("hex");
}
