/**
 * GET /api/health — liveness probe (with optional DB ping)
 *
 * Returns:
 *   200 — service is up and the DB responds to a `SELECT 1`.
 *   503 — service is up but the DB is unreachable.
 *
 * Body shape (on 200):
 *   { status: "ok", timestamp, version, env, db: "up" }
 *
 * Body shape (on 503):
 *   { status: "degraded", timestamp, version, env, db: "down", error: <string> }
 */
import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { env } from "@/lib/env";
import { db } from "@/lib/db";

export const runtime = "nodejs";

// package.json is at the project root
// eslint-disable-next-line @typescript-eslint/no-var-requires
import pkg from "../../../../package.json" with { type: "json" };
const VERSION: string = (pkg as { version: string }).version;

export async function GET(): Promise<Response> {
  let dbStatus: "up" | "down" = "up";
  let dbError: string | undefined;

  try {
    await db.execute(sql`SELECT 1`);
  } catch (err) {
    dbStatus = "down";
    dbError = err instanceof Error ? err.message : String(err);
  }

  const body = {
    status: dbStatus === "up" ? "ok" : "degraded",
    service: "climagile-api",
    timestamp: new Date().toISOString(),
    version: VERSION,
    env: env.CLIMAGILE_ENV,
    db: dbStatus,
    ...(dbError ? { error: dbError } : {}),
  };

  return NextResponse.json(body, {
    status: dbStatus === "up" ? 200 : 503,
  });
}
