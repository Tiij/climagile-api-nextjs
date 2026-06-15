/**
 * Integration tests for POST /api/beta
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const infoMock = vi.fn();
  const warnMock = vi.fn();
  const errorMock = vi.fn();
  const debugMock = vi.fn();
  const fatalMock = vi.fn();
  const traceMock = vi.fn();

  const sendBetaNotificationMock = vi.fn(async () => true);
  const checkRateLimitMock = vi.fn(async () => ({ allowed: true }));

  // In-memory beta_inscriptions store. We identify the table by the
  // presence of a unique `email` column.
  const betaInscriptions: any[] = [];
  let nextBetaId = 1;
  // Tracks whether the next insert should be treated as a duplicate.
  let forceDuplicate = false;

  const buildChain = (kind: "select" | "insert", table: any) => {
    const state: any = { kind, values: null, where: null, limit: 1000, set: null };
    const builder: any = {
      where: (w: any) => {
        state.where = w;
        return builder;
      },
      limit: (n: number) => {
        state.limit = n;
        return builder;
      },
      values: (v: any) => {
        state.values = v;
        return builder;
      },
      set: (s: any) => {
        state.set = s;
        return builder;
      },
      onDuplicateKeyUpdate: (s: any) => {
        state.set = s;
        return builder;
      },
      then: (resolve: any, reject: any) => {
        try {
          const isBeta =
            table &&
            typeof table === "object" &&
            "email" in table &&
            !("requestCount" in table);
          if (state.kind === "select") {
            resolve([]);
            return;
          }
          if (state.kind === "insert") {
            if (isBeta) {
              if (forceDuplicate) {
                forceDuplicate = false;
                resolve({ affectedRows: 0 });
                return;
              }
              const newRow: any = { ...state.values };
              newRow.id = nextBetaId++;
              betaInscriptions.push(newRow);
              resolve({ insertId: newRow.id, affectedRows: 1 });
              return;
            }
            resolve({ insertId: 1, affectedRows: 1 });
            return;
          }
          resolve(undefined);
        } catch (err) {
          reject(err);
        }
      },
    };
    return builder;
  };

  const db: any = {
    select: () => ({
      from: (table: any) => buildChain("select", table),
    }),
    insert: (table: any) => buildChain("insert", table),
  };

  const envMock = {
    CLIMAGILE_ENV: "test",
    CLIMAGILE_HMAC_REQUIRED: false,
    CLIMAGILE_HMAC_SECRET: "test-secret-32-chars-min-AAAAA",
    CLIMAGILE_HMAC_TOLERANCE: 300,
    CLIMAGILE_LEADS_TO: "leads@example.com",
    CLIMAGILE_BETA_TO: "beta@example.com",
    CLIMAGILE_RATE_LIMIT_LEAD: 5,
    CLIMAGILE_RATE_LIMIT_BETA: 3,
    CLIMAGILE_MAX_PAYLOAD_SIZE: 65536,
    CLIMAGILE_DISABLE_MAIL: true,
    CLIMAGILE_TRUSTED_PROXY: "1",
    CLIMAGILE_DB_USER: "clim",
    CLIMAGILE_DB_PASS: "test",
    CLIMAGILE_ALLOWED_ORIGINS: ["https://climagile.fr"],
    CLIMAGILE_BASE_URL: "https://climagile.fr",
  };

  return {
    infoMock,
    warnMock,
    errorMock,
    debugMock,
    fatalMock,
    traceMock,
    sendBetaNotificationMock,
    checkRateLimitMock,
    betaInscriptions,
    db,
    envMock,
    setForceDuplicate: (v: boolean) => {
      forceDuplicate = v;
    },
  };
});

vi.mock("@/lib/db", () => ({ db: mocks.db }));

vi.mock("@/lib/db/schema", () => {
  const makeCol = (name: string) =>
    new Proxy(
      { name },
      {
        get: (target, prop) => {
          if (prop === "name") return target.name;
          return (..._args: unknown[]) => ({ __sql: name });
        },
      },
    );
  return {
    leads: {
      id: makeCol("id"),
      email: makeCol("email"),
      timestamp: makeCol("timestamp"),
      nom: makeCol("nom"),
      societe: makeCol("societe"),
      telephone: makeCol("telephone"),
      typeInstallation: makeCol("typeInstallation"),
      mode: makeCol("mode"),
      segment: makeCol("segment"),
      particulierDevis: makeCol("particulierDevis"),
      puissanceKw: makeCol("puissanceKw"),
      source: makeCol("source"),
      platform: makeCol("platform"),
      appVersion: makeCol("appVersion"),
      payloadJson: makeCol("payloadJson"),
      projectId: makeCol("projectId"),
      createdAt: makeCol("createdAt"),
    },
    betaInscriptions: {
      id: makeCol("id"),
      email: makeCol("email"),
      source: makeCol("source"),
      platform: makeCol("platform"),
      createdAt: makeCol("createdAt"),
    },
    rateLimit: {
      ip: makeCol("ip"),
      endpoint: makeCol("endpoint"),
      windowStart: makeCol("windowStart"),
      requestCount: makeCol("requestCount"),
    },
    rateLimitBackoff: {
      ip: makeCol("ip"),
      endpoint: makeCol("endpoint"),
      backoffCount: makeCol("backoffCount"),
      blockedUntil: makeCol("blockedUntil"),
      updatedAt: makeCol("updatedAt"),
    },
  };
});

vi.mock("@/lib/env", () => ({ env: mocks.envMock }));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: (...a: unknown[]) => mocks.infoMock(...a),
    warn: (...a: unknown[]) => mocks.warnMock(...a),
    error: (...a: unknown[]) => mocks.errorMock(...a),
    debug: (...a: unknown[]) => mocks.debugMock(...a),
    fatal: (...a: unknown[]) => mocks.fatalMock(...a),
    trace: (...a: unknown[]) => mocks.traceMock(...a),
    child: vi.fn(),
  },
}));

vi.mock("@/lib/email/service", () => ({
  sendBetaNotification: (...args: unknown[]) =>
    (mocks.sendBetaNotificationMock as unknown as (...a: unknown[]) => unknown)(...args),
}));

vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: (...args: unknown[]) =>
    (mocks.checkRateLimitMock as unknown as (...a: unknown[]) => unknown)(...args),
}));

import { POST } from "@/app/api/beta/route";

function makeRequest(
  body: string | object | null,
  opts: { contentType?: string; signature?: string } = {}
): Request {
  const init: RequestInit = {
    method: "POST",
    headers: {
      "Content-Type":
        opts.contentType ?? "application/json; charset=utf-8",
    } as Record<string, string>,
  };
  if (body !== null) {
    init.body = typeof body === "string" ? body : JSON.stringify(body);
  }
  if (opts.signature) {
    (init.headers as Record<string, string>)["x-climagile-signature"] =
      opts.signature;
  }
  return new Request("http://localhost/api/beta", init);
}

beforeEach(() => {
  mocks.betaInscriptions.length = 0;
  mocks.infoMock.mockReset();
  mocks.warnMock.mockReset();
  mocks.errorMock.mockReset();
  mocks.sendBetaNotificationMock.mockReset();
  mocks.sendBetaNotificationMock.mockResolvedValue(true);
  mocks.checkRateLimitMock.mockReset();
  mocks.checkRateLimitMock.mockResolvedValue({ allowed: true });
  mocks.setForceDuplicate(false);
  mocks.envMock.CLIMAGILE_HMAC_REQUIRED = false;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/beta", () => {
  it("returns 200 with alreadyRegistered=false for a new email", async () => {
    const req = makeRequest({ email: "new@example.com" });
    const res = await POST(req as any);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.alreadyRegistered).toBe(false);
    expect(mocks.betaInscriptions.length).toBe(1);
  });

  it("returns 200 with alreadyRegistered=true on duplicate", async () => {
    mocks.setForceDuplicate(true);
    const req = makeRequest({ email: "dup@example.com" });
    const res = await POST(req as any);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.alreadyRegistered).toBe(true);
    // The duplicate insert should NOT add a new row.
    expect(mocks.betaInscriptions.length).toBe(0);
  });

  it("returns 400 with errors for invalid email", async () => {
    const req = makeRequest({ email: "not-an-email" });
    const res = await POST(req as any);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error).toBe("validation_failed");
    expect(Array.isArray(json.errors)).toBe(true);
  });

  it("returns 400 for empty body", async () => {
    const req = makeRequest({});
    const res = await POST(req as any);
    expect(res.status).toBe(400);
  });

  it("returns 200 silently on honeypot", async () => {
    const req = makeRequest({
      email: "real@example.com",
      website: "http://spam",
    });
    const res = await POST(req as any);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(mocks.betaInscriptions.length).toBe(0);
  });

  it("returns 429 when rate-limit denies", async () => {
    (mocks.checkRateLimitMock as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      allowed: false,
      retryAfter: 60,
    });
    const req = makeRequest({ email: "new@example.com" });
    const res = await POST(req as any);
    expect(res.status).toBe(429);
  });
});
