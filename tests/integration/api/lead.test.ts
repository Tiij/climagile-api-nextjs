/**
 * Integration tests for POST /api/lead
 *
 * Mocks the database (Drizzle), email service, and rate-limit so we can
 * exercise the pipeline end-to-end (HMAC, honeypot, validation, success).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// Mocks — declared before importing the SUT.
// ---------------------------------------------------------------------------

const mocks = vi.hoisted(() => {
  const infoMock = vi.fn();
  const warnMock = vi.fn();
  const errorMock = vi.fn();
  const debugMock = vi.fn();
  const fatalMock = vi.fn();
  const traceMock = vi.fn();

  const sendLeadNotificationMock = vi.fn(async () => true);
  const sendBetaNotificationMock = vi.fn(async () => true);

  const checkRateLimitMock = vi.fn(async () => ({ allowed: true }));

  // In-memory leads store. We identify the table via a property of the
  // schema proxy — the rate-limit tables have columns named `ip`/
  // `requestCount`, the `leads` table has columns named `email`/`nom`.
  const leads: any[] = [];
  let nextLeadId = 1;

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
          // Detect table type by inspecting a known column on the proxy.
          // The schema mock returns proxies with `.name` matching the
          // column name; we look at the value of an identifying column.
          const isLeads =
            table &&
            typeof table === "object" &&
            // The leads schema exposes `email` (string) and `nom` (string).
            // rate-limit exposes `requestCount` (number) and `ip` (string).
            "email" in table &&
            "nom" in table;
          const isRateLimit =
            table &&
            typeof table === "object" &&
            "requestCount" in table &&
            !isLeads;
          const isRateLimitBackoff =
            table &&
            typeof table === "object" &&
            "backoffCount" in table &&
            !isLeads &&
            !isRateLimit;

          if (state.kind === "select") {
            // We do not store rate-limit rows locally; just return empty.
            if (isRateLimit || isRateLimitBackoff) {
              resolve([]);
              return;
            }
            const out = leads.slice(0, state.limit);
            resolve(out);
            return;
          }
          if (state.kind === "insert") {
            if (isLeads) {
              const newRow: any = { ...state.values };
              newRow.id = nextLeadId++;
              leads.push(newRow);
              resolve({ insertId: newRow.id });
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

  // Mock env: HMAC NOT required by default, sensible rate limits.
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
    sendLeadNotificationMock,
    sendBetaNotificationMock,
    checkRateLimitMock,
    leads,
    db,
    envMock,
  };
});

vi.mock("@/lib/db", () => ({
  db: mocks.db,
  schema: {},
}));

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
      timestamp: makeCol("timestamp"),
      nom: makeCol("nom"),
      societe: makeCol("societe"),
      email: makeCol("email"),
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
  sendLeadNotification: (...args: unknown[]) =>
    (mocks.sendLeadNotificationMock as unknown as (...a: unknown[]) => unknown)(...args),
  sendBetaNotification: (...args: unknown[]) =>
    (mocks.sendBetaNotificationMock as unknown as (...a: unknown[]) => unknown)(...args),
}));

// Bypass the rate-limit module — we exercise it independently.
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: (...args: unknown[]) =>
    (mocks.checkRateLimitMock as unknown as (...a: unknown[]) => unknown)(...args),
}));

// ---------------------------------------------------------------------------
// SUT imports — after mocks are wired up.
// ---------------------------------------------------------------------------
import { POST } from "@/app/api/lead/route";
import { signHmac } from "@/lib/hmac";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeRequest(
  body: string | object | null,
  opts: {
    contentLength?: number;
    contentType?: string;
    signature?: string;
    method?: string;
  } = {}
): Request {
  const init: RequestInit = {
    method: opts.method ?? "POST",
    headers: {
      "Content-Type":
        opts.contentType ?? "application/json; charset=utf-8",
    } as Record<string, string>,
  };
  if (body !== null) {
    init.body = typeof body === "string" ? body : JSON.stringify(body);
  }
  if (opts.contentLength !== undefined) {
    (init.headers as Record<string, string>)["content-length"] =
      String(opts.contentLength);
  }
  if (opts.signature) {
    (init.headers as Record<string, string>)["x-climagile-signature"] =
      opts.signature;
  }
  return new Request("http://localhost/api/lead", init);
}

function validLead(overrides: Record<string, unknown> = {}) {
  return {
    nom: "Jean Dupont",
    email: "jean.dupont@acme.fr",
    telephone: "06 12 34 56 78",
    typeInstallation: "air-air",
    mode: "simple",
    particulierDevis: false,
    resultat: {
      puissanceMin: 3.2,
      puissanceRecommandee: 5.0,
      puissanceMax: 7.0,
      deltaT: 7.5,
      ratioApplique: 1.1,
    },
    ...overrides,
  };
}

beforeEach(() => {
  mocks.leads.length = 0;
  mocks.infoMock.mockReset();
  mocks.warnMock.mockReset();
  mocks.errorMock.mockReset();
  mocks.sendLeadNotificationMock.mockReset();
  mocks.sendLeadNotificationMock.mockResolvedValue(true);
  mocks.checkRateLimitMock.mockReset();
  mocks.checkRateLimitMock.mockResolvedValue({ allowed: true });
  mocks.envMock.CLIMAGILE_HMAC_REQUIRED = false;
  mocks.envMock.CLIMAGILE_DISABLE_MAIL = true;
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("POST /api/lead", () => {
  it("returns 400 when body is empty", async () => {
    const req = makeRequest("");
    const res = await POST(req as any);
    expect(res.status).toBe(400);
  });

  it("returns 413 when body exceeds CLIMAGILE_MAX_PAYLOAD_SIZE", async () => {
    const big = "x".repeat(70_000);
    const req = makeRequest(big);
    const res = await POST(req as any);
    expect(res.status).toBe(413);
    const json = await res.json();
    expect(json.error).toBe("payload_too_large");
  });

  it("returns 200 silently (honeypot) when website is filled", async () => {
    const payload = { ...validLead(), website: "http://spam.example" };
    const req = makeRequest(payload);
    const res = await POST(req as any);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(mocks.leads.length).toBe(0);
    expect(mocks.sendLeadNotificationMock).not.toHaveBeenCalled();
  });

  it("returns 200 silently (honeypot) when url is filled", async () => {
    const payload = { ...validLead(), url: "http://spam.example" };
    const req = makeRequest(payload);
    const res = await POST(req as any);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(mocks.leads.length).toBe(0);
  });

  it("returns 401 when HMAC is required but signature is missing", async () => {
    mocks.envMock.CLIMAGILE_HMAC_REQUIRED = true;
    const req = makeRequest(validLead());
    const res = await POST(req as any);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toMatch(/hmac_/);
  });

  it("returns 401 when HMAC signature is invalid", async () => {
    mocks.envMock.CLIMAGILE_HMAC_REQUIRED = true;
    const body = JSON.stringify(validLead());
    const req = makeRequest(body, {
      signature: "t=1700000000,v1=" + "0".repeat(64),
    });
    const res = await POST(req as any);
    expect(res.status).toBe(401);
  });

  it("returns 200 with lead_id, segment and pdf_url on valid payload + valid HMAC", async () => {
    mocks.envMock.CLIMAGILE_HMAC_REQUIRED = true;
    const body = JSON.stringify(validLead());
    const sig = signHmac(mocks.envMock.CLIMAGILE_HMAC_SECRET, body);
    const req = makeRequest(body, { signature: sig });
    const res = await POST(req as any);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(typeof json.lead_id).toBe("number");
    expect(json.segment).toBe("B2B");
    expect(json.pdf_url).toMatch(/^\/api\/pdf\/\d+$/);
    expect(mocks.leads.length).toBe(1);
    expect(mocks.leads[0].email).toBe("jean.dupont@acme.fr");
  });

  it("returns 200 with segment B2C when particulierDevis=true", async () => {
    const body = JSON.stringify(validLead({ particulierDevis: true }));
    const req = makeRequest(body);
    const res = await POST(req as any);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.segment).toBe("B2C");
  });

  it("returns 400 with errors when payload is invalid", async () => {
    const bad = validLead({ email: "not-an-email" });
    const req = makeRequest(bad);
    const res = await POST(req as any);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error).toBe("validation_failed");
    expect(Array.isArray(json.errors)).toBe(true);
    expect(json.errors.length).toBeGreaterThan(0);
  });

  it("returns 400 when JSON is malformed", async () => {
    const req = makeRequest("not json {");
    const res = await POST(req as any);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("invalid_json");
  });

  it("returns 400 when payload is not an object", async () => {
    const req = makeRequest(JSON.stringify([1, 2, 3]));
    const res = await POST(req as any);
    expect(res.status).toBe(400);
  });

  it("attaches X-Request-ID header to all responses", async () => {
    const req = makeRequest(validLead());
    const res = await POST(req as any);
    expect(res.headers.get("X-Request-ID")).toBeTruthy();
  });

  it("returns 429 when rate-limit denies the request", async () => {
    (mocks.checkRateLimitMock as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      allowed: false,
      retryAfter: 60,
    });
    const req = makeRequest(validLead());
    const res = await POST(req as any);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
  });
});
