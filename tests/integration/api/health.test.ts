/**
 * Integration tests for GET /api/health
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const executeMock = vi.fn(async () => [[{ "1": 1 }]]);
  return {
    executeMock,
  };
});

vi.mock("@/lib/db", () => {
  const db: any = {
    execute: (...args: unknown[]) => (mocks.executeMock as any)(...args),
  };
  return { db };
});

vi.mock("@/lib/env", () => ({
  env: {
    CLIMAGILE_ENV: "test",
    CLIMAGILE_BASE_URL: "https://climagile.fr",
  },
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
    trace: vi.fn(),
    child: vi.fn(),
  },
}));

import { GET } from "@/app/api/health/route";

beforeEach(() => {
  mocks.executeMock.mockReset();
  mocks.executeMock.mockResolvedValue([[{ "1": 1 }]]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/health", () => {
  it("returns 200 with status=ok when DB is up", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("ok");
    expect(json.db).toBe("up");
    expect(json.env).toBe("test");
    expect(typeof json.timestamp).toBe("string");
    expect(typeof json.version).toBe("string");
  });

  it("returns 503 with status=degraded when DB throws", async () => {
    mocks.executeMock.mockRejectedValueOnce(new Error("connection lost"));
    const res = await GET();
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.status).toBe("degraded");
    expect(json.db).toBe("down");
    expect(typeof json.error).toBe("string");
  });
});
