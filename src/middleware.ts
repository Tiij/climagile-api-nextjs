import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";

/**
 * Edge middleware — CORS preflight + allowed-origin response headers.
 *
 * Mirrors the legacy `lib/Cors.php` behaviour:
 *   - Whitelist is read from CLIMAGILE_ALLOWED_ORIGINS (CSV)
 *   - Preflight (OPTIONS) returns 204 with CORS headers
 *   - Out-of-origin requests are not blocked here (the API route itself
 *     enforces the check on POST via the same whitelist)
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, X-Climagile-Signature, X-Request-ID, Authorization",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

function isAllowed(origin: string | null): boolean {
  if (!origin) return false;
  return env.CLIMAGILE_ALLOWED_ORIGINS.includes(origin);
}

export function middleware(req: NextRequest) {
  const origin = req.headers.get("origin");

  // Preflight
  if (req.method === "OPTIONS") {
    const headers = new Headers(CORS_HEADERS);
    if (isAllowed(origin)) {
      headers.set("Access-Control-Allow-Origin", origin as string);
    }
    return new NextResponse(null, { status: 204, headers });
  }

  // Pass-through with security headers
  const res = NextResponse.next();
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    res.headers.set(k, v);
  }
  if (isAllowed(origin)) {
    res.headers.set("Access-Control-Allow-Origin", origin as string);
  }
  return res;
}

export const config = {
  matcher: ["/api/:path*"],
};
