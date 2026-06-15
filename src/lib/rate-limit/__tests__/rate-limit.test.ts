import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { checkRateLimit } from "@/lib/rate-limit";

// `vi.hoisted` runs before any `vi.mock` factory, so the test body and the
// `@/lib/db` mock factory below can both reference the exact same Map
// instances. We do this via a globally-shared object instead of through
// the `mock-db` helper module to avoid a chicken-and-egg import cycle.
const hoistedTables = vi.hoisted(() => ({
  rate_limit: { rows: new Map<string, any>() },
  rate_limit_backoff: { rows: new Map<string, any>() },
}));

// We mock the Drizzle `eq/and/gt` operators so that our test harness can
// inspect the resulting where-conditions. We do this by re-exporting the
// operators from a shim file and pointing @/lib/db at the shim.
vi.mock("drizzle-orm", async () => {
  const actual = await vi.importActual<any>("drizzle-orm");
  const makeEq = (col: { name: string }, value: unknown) => ({
    __op: "eq",
    col,
    value,
  });
  const makeAnd = (...conds: any[]) => ({ __op: "and", conds });
  const makeGt = (col: { name: string }, value: unknown) => ({
    __op: "gt",
    col,
    value,
  });
  return {
    ...actual,
    eq: makeEq,
    and: makeAnd,
    gt: makeGt,
  };
});

// Mock the schema with proxy columns whose `.name` returns the column name.
// The proxies also expose `__tableName` so the @/lib/db mock factory below
// can find the matching in-memory storage for each table.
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
  const makeTable = (tableName: string, cols: Record<string, unknown>) => {
    const t: any = { __tableName: tableName };
    for (const [k, v] of Object.entries(cols)) t[k] = v;
    return t;
  };
  return {
    rateLimit: makeTable("rate_limit", {
      ip: makeCol("ip"),
      endpoint: makeCol("endpoint"),
      windowStart: makeCol("windowStart"),
      requestCount: makeCol("requestCount"),
    }),
    rateLimitBackoff: makeTable("rate_limit_backoff", {
      ip: makeCol("ip"),
      endpoint: makeCol("endpoint"),
      backoffCount: makeCol("backoffCount"),
      blockedUntil: makeCol("blockedUntil"),
      updatedAt: makeCol("updatedAt"),
    }),
  };
});

// Mock the DB module
vi.mock("@/lib/db", async () => {
  const tableStore: Record<string, { rows: Map<string, any> }> = {
    rate_limit: { rows: hoistedTables.rate_limit.rows },
    rate_limit_backoff: { rows: hoistedTables.rate_limit_backoff.rows },
  };

  const resolveTable = (table: any) => {
    return tableStore[table.__tableName] ?? { rows: new Map() };
  };

  const evalWhere = (w: any, row: any): boolean => {
    if (!w) return true;
    if (w.__op === "eq") return row[w.col.name] === w.value;
    if (w.__op === "and") return w.conds.every((c: any) => evalWhere(c, row));
    if (w.__op === "gt") {
      const a = row[w.col.name]?.getTime?.() ?? row[w.col.name];
      const b = w.value?.getTime?.() ?? w.value;
      return a > b;
    }
    return true;
  };

  const buildChain = (table: any, op: "select" | "insert") => {
    const state: any = { kind: op, where: null, set: null, values: null, limit: 1000, table };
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
          const store = resolveTable(state.table);
          if (state.kind === "select") {
            const out: any[] = [];
            for (const row of store.rows.values()) {
              if (evalWhere(state.where, row)) {
                out.push(row);
                if (out.length >= state.limit) break;
              }
            }
            resolve(out);
            return;
          }
          if (state.kind === "insert") {
            const v = state.values;
            const isBackoff = state.table.__tableName === "rate_limit_backoff";
            const key = isBackoff
              ? `${v.ip}|${v.endpoint}`
              : `${v.ip}|${v.endpoint}|${v.windowStart.getTime()}`;
            const existing = store.rows.get(key);
            if (existing) {
              // Drizzle's `sql\`${col} + 1\`` returns a SQL object whose
              // stringified form includes the column name. We can't
              // introspect that directly, but we can rely on the source
              // pattern: the production code uses
              // `sql\`${rateLimit.requestCount} + 1\``, which serializes
              // to something containing "requestCount" and "+ 1". Our
              // col proxy returns `{__sql: name}` for any function call,
              // which means the sql tag gets that placeholder.
              const setSerialised = JSON.stringify(state.set);
              if (setSerialised?.includes("requestCount") && setSerialised?.includes("+ 1")) {
                existing.requestCount += 1;
              } else if (setSerialised?.includes("backoffCount") && setSerialised?.includes("+ 1")) {
                existing.backoffCount += 1;
              } else if (state.set && typeof state.set === "object") {
                if ("requestCount" in state.set) existing.requestCount = state.set.requestCount;
                if ("backoffCount" in state.set) existing.backoffCount = state.set.backoffCount;
                if ("blockedUntil" in state.set) existing.blockedUntil = state.set.blockedUntil;
                if ("updatedAt" in state.set) existing.updatedAt = state.set.updatedAt;
              }
            } else {
              store.rows.set(key, { ...v });
            }
            resolve(undefined);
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
    select: (cols: any) => ({
      from: (table: any) => {
        const b = buildChain(table, "select");
        const project = (row: any) => {
          const out: any = {};
          for (const c of Object.values(cols) as any[]) {
            if (c?.name) out[c.name] = row[c.name];
          }
          return out;
        };
        const origThen = b.then;
        b.then = (resolve: any, reject: any) =>
          origThen.call(b, (rows: any[]) => resolve(rows.map(project)), reject);
        return b;
      },
    }),
    insert: (table: any) => buildChain(table, "insert"),
  };

  return { db, __tables: tableStore };
});

const fakeHeaders = (ip = "203.0.113.7") => {
  const h = new Headers();
  h.set("x-forwarded-for", ip);
  return h;
};

describe("checkRateLimit", () => {
  beforeEach(() => {
    process.env.CLIMAGILE_TRUSTED_PROXY = "1";
    hoistedTables.rate_limit.rows.clear();
    hoistedTables.rate_limit_backoff.rows.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("allows requests under the limit", async () => {
    const headers = fakeHeaders("203.0.113.7");
    for (let i = 0; i < 3; i++) {
      const res = await checkRateLimit("test", 5, headers);
      expect(res.allowed).toBe(true);
    }
  });

  it("blocks requests over the limit", async () => {
    const headers = fakeHeaders("198.51.100.42");
    for (let i = 0; i < 5; i++) {
      const res = await checkRateLimit("test", 5, headers);
      expect(res.allowed).toBe(true);
    }
    const blocked = await checkRateLimit("test", 5, headers);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBeDefined();
  });

  it("schedules exponential backoff with doubled minutes", async () => {
    const headers = fakeHeaders("198.51.100.99");
    for (let i = 0; i < 3; i++) {
      await checkRateLimit("test", 2, headers);
    }
    const backoff = hoistedTables.rate_limit_backoff.rows.values().next().value;
    expect(backoff).toBeTruthy();
    expect(backoff.backoffCount).toBe(1);
    const diffMin = (backoff.blockedUntil.getTime() - Date.now()) / 60_000;
    expect(diffMin).toBeGreaterThan(1.5);
    expect(diffMin).toBeLessThan(2.5);
  });

  it("rejects requests when currently in an active backoff window", async () => {
    const headers = fakeHeaders("198.51.100.55");
    hoistedTables.rate_limit_backoff.rows.set("198.51.100.55|test", {
      ip: "198.51.100.55",
      endpoint: "test",
      backoffCount: 3,
      blockedUntil: new Date(Date.now() + 5 * 60_000),
      updatedAt: new Date(),
    });
    const res = await checkRateLimit("test", 5, headers);
    expect(res.allowed).toBe(false);
    expect(res.retryAfter).toBeGreaterThan(0);
  });

  it("fails open in dev/test when the DB throws", async () => {
    process.env.CLIMAGILE_ENV = "dev";
    const headers = fakeHeaders("203.0.113.50");

    const dbMod = await import("@/lib/db");
    const original = (dbMod.db as any).select;
    (dbMod.db as any).select = () => {
      throw new Error("simulated DB outage");
    };

    const res = await checkRateLimit("test", 5, headers);
    expect(res.allowed).toBe(true);

    (dbMod.db as any).select = original;
  });

  it("fails closed in prod when the DB throws", async () => {
    process.env.CLIMAGILE_ENV = "prod";
    const headers = fakeHeaders("203.0.113.51");

    const dbMod = await import("@/lib/db");
    const original = (dbMod.db as any).select;
    (dbMod.db as any).select = () => {
      throw new Error("simulated DB outage");
    };

    const res = await checkRateLimit("test", 5, headers);
    expect(res.allowed).toBe(false);
    expect(res.retryAfter).toBe(60);

    (dbMod.db as any).select = original;
  });
});
