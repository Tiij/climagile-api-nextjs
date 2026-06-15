/**
 * POST /api/lead — endpoint de capture de leads Climagile
 *
 * Pipeline (mirror legacy `api/lead.php`) :
 *   1. Correlation ID
 *   2. Read raw body (enforce CLIMAGILE_MAX_PAYLOAD_SIZE)
 *   3. Parse JSON
 *   4. Honeypot (silent 200 on `website`/`url` non-empty)
 *   5. HMAC verification (if CLIMAGILE_HMAC_REQUIRED)
 *   6. Rate limit (5/min default — env override)
 *   7. LeadService.createLead
 *   8. JSON response
 *
 * The legacy CORS preflight (OPTIONS) is handled in `src/middleware.ts`.
 */
import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { verifyHmac } from "@/lib/hmac";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  jsonError,
  jsonOk,
  readRawBody,
  getCorrelationId,
} from "@/lib/api-helpers";
import { createLead } from "@/lib/services/LeadService";

export const runtime = "nodejs";

export async function POST(request: NextRequest): Promise<Response> {
  const correlationId = getCorrelationId(request);

  // 1+2. Read raw body (enforces size)
  const bodyResult = await readRawBody(
    request,
    env.CLIMAGILE_MAX_PAYLOAD_SIZE,
    correlationId
  );
  if (!bodyResult.ok) return bodyResult.error;
  const raw = bodyResult.raw;

  // 3. Parse JSON
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return jsonError(
      400,
      "invalid_json",
      "Invalid JSON.",
      undefined,
      correlationId
    );
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    return jsonError(
      400,
      "invalid_payload",
      "Payload must be a JSON object.",
      undefined,
      correlationId
    );
  }

  const payloadObj = payload as Record<string, unknown>;

  // 4. Honeypot (anti-spam) — silent 200
  const honeypot = payloadObj["website"] ?? payloadObj["url"];
  if (typeof honeypot === "string" && honeypot.trim() !== "") {
    logger.info(
      { event: "honeypot_triggered", correlation_id: correlationId },
      "honeypot triggered"
    );
    return jsonOk({}, 200, correlationId);
  }

  // 5. HMAC verification
  if (env.CLIMAGILE_HMAC_REQUIRED) {
    const sigHeader =
      request.headers.get("x-climagile-signature") ?? "";
    const result = verifyHmac(
      env.CLIMAGILE_HMAC_SECRET,
      raw,
      sigHeader,
      env.CLIMAGILE_HMAC_TOLERANCE
    );
    if (!result.ok) {
      return jsonError(
        401,
        `hmac_${result.reason}`,
        "Invalid or missing signature.",
        undefined,
        correlationId
      );
    }
  }

  // 6. Rate limit
  const rl = await checkRateLimit("lead", env.CLIMAGILE_RATE_LIMIT_LEAD, request.headers);
  if (!rl.allowed) {
    const headers = new Headers({
      "Content-Type": "application/json; charset=utf-8",
    });
    headers.set("X-Request-ID", correlationId);
    if (rl.retryAfter !== undefined) {
      headers.set("Retry-After", String(rl.retryAfter));
    }
    return new Response(
      JSON.stringify({
        ok: false,
        error: "rate_limited",
        message: "Trop de requetes. Reessayez dans 1 minute.",
      }),
      { status: 429, headers }
    );
  }

  // 7. Service
  let result;
  try {
    result = await createLead(payload, correlationId);
  } catch (err) {
    logger.error(
      {
        event: "lead_unexpected_error",
        correlation_id: correlationId,
        error: err instanceof Error ? err.message : String(err),
      },
      "lead: unexpected error in route handler"
    );
    return jsonError(
      500,
      "internal_error",
      "Internal server error.",
      undefined,
      correlationId
    );
  }

  if (!result.ok) {
    return jsonError(
      400,
      "validation_failed",
      "Lead validation failed.",
      { errors: result.errors },
      correlationId
    );
  }

  // 8. Réponse succès
  return jsonOk(
    {
      message: "Lead reçu. Notre équipe vous recontactera sous 24h.",
      segment: result.segment,
      lead_id: result.leadId,
      pdf_url: `/api/pdf/${result.leadId}`,
    },
    200,
    correlationId
  );
}

export async function OPTIONS(): Promise<Response> {
  // Handled in middleware.ts; provide a 204 fallback for direct hits.
  return new Response(null, { status: 204 });
}
