// Test-only helper: exposes the mock DB tables for inspection / reset.
// The vitest mock factory at the top of rate-limit.test.ts replaces @/lib/db
// with a plain object whose internal storage is these same Maps.
export interface MockTables {
  rate_limit: { rows: Map<string, any> };
  rate_limit_backoff: { rows: Map<string, any> };
}

export const mockDb: MockTables = {
  rate_limit: { rows: new Map<string, any>() },
  rate_limit_backoff: { rows: new Map<string, any>() },
};
