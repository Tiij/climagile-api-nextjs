import {
  mysqlTable,
  bigint,
  varchar,
  datetime,
  timestamp,
  json,
  tinyint,
  smallint,
  int,
  mysqlEnum,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/mysql-core";

/**
 * Climagile — Drizzle schema
 *
 * Mirrors `api/migration.sql` + `api/migration_v2.sql` from the legacy PHP
 * implementation. Field names keep the snake_case convention used in MySQL
 * to keep the manual SQL migration in `drizzle/0001_init.sql` aligned.
 *
 * Differences vs the legacy schema:
 *  - All tables get an autoincrement surrogate `id` (rate_limit, rate_limit_backoff)
 *    so Drizzle and the manual SQL stay trivially equivalent.
 *  - `payload_json` typed as `json()` (LONG-TEXT under the hood in MySQL).
 */

// --------------------------------------------------------------------------
// leads
// --------------------------------------------------------------------------
export const leads = mysqlTable(
  "leads",
  {
    id: bigint("id", { mode: "number", unsigned: true })
      .autoincrement()
      .notNull(),
    timestamp: datetime("timestamp", { mode: "date" }).notNull(),
    nom: varchar("nom", { length: 120 }).notNull(),
    societe: varchar("societe", { length: 120 }),
    email: varchar("email", { length: 180 }).notNull(),
    telephone: varchar("telephone", { length: 30 }).notNull(),
    typeInstallation: mysqlEnum("type_installation", ["air-air", "air-eau"]).notNull(),
    mode: mysqlEnum("mode", ["simple", "pieces"]).notNull(),
    segment: mysqlEnum("segment", ["B2B", "B2C"]).notNull(),
    particulierDevis: tinyint("particulier_devis").notNull().default(0),
    puissanceKw: varchar("puissance_kw", { length: 120 }),
    source: varchar("source", { length: 80 }).default("site-climagile.fr"),
    platform: mysqlEnum("platform", ["web", "ios", "android"])
      .notNull()
      .default("web"),
    appVersion: varchar("app_version", { length: 20 }),
    payloadJson: json("payload_json").$type<Record<string, unknown>>().notNull(),
    projectId: varchar("project_id", { length: 60 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => ({
    idx_timestamp: index("idx_timestamp").on(t.timestamp),
    idx_email: index("idx_email").on(t.email),
    idx_type_installation: index("idx_type_installation").on(t.typeInstallation),
    idx_segment: index("idx_segment").on(t.segment),
    idx_platform: index("idx_platform").on(t.platform),
    idx_project_id: index("idx_project_id").on(t.projectId),
    idx_created_at: index("idx_created_at").on(t.createdAt),
  })
);

// --------------------------------------------------------------------------
// beta_inscriptions
// --------------------------------------------------------------------------
export const betaInscriptions = mysqlTable(
  "beta_inscriptions",
  {
    id: bigint("id", { mode: "number", unsigned: true })
      .autoincrement()
      .notNull(),
    email: varchar("email", { length: 180 }).notNull(),
    source: varchar("source", { length: 80 }).default("cta-install-appli"),
    platform: mysqlEnum("platform", ["web", "ios", "android"])
      .notNull()
      .default("web"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => ({
    uk_email: uniqueIndex("uk_email").on(t.email),
    idx_source: index("idx_source").on(t.source),
    idx_created_at: index("idx_created_at").on(t.createdAt),
  })
);

// --------------------------------------------------------------------------
// rate_limit (counter per (ip, endpoint, window_start))
// --------------------------------------------------------------------------
export const rateLimit = mysqlTable(
  "rate_limit",
  {
    id: bigint("id", { mode: "number", unsigned: true })
      .autoincrement()
      .notNull(),
    ip: varchar("ip", { length: 45 }).notNull(),
    endpoint: varchar("endpoint", { length: 20 }).notNull(),
    windowStart: datetime("window_start", { mode: "date" }).notNull(),
    requestCount: smallint("request_count").notNull().default(1),
    lastBlockedAt: datetime("last_blocked_at", { mode: "date" }),
    totalBlocks: int("total_blocks").notNull().default(0),
  },
  (t) => ({
    pk_rate_limit: primaryKey({ columns: [t.ip, t.endpoint, t.windowStart] }),
    idx_window: index("idx_window").on(t.windowStart),
  })
);

// --------------------------------------------------------------------------
// rate_limit_backoff (exponential backoff per (ip, endpoint))
// --------------------------------------------------------------------------
export const rateLimitBackoff = mysqlTable(
  "rate_limit_backoff",
  {
    ip: varchar("ip", { length: 45 }).notNull(),
    endpoint: varchar("endpoint", { length: 20 }).notNull(),
    backoffCount: tinyint("backoff_count").notNull().default(1),
    blockedUntil: datetime("blocked_until", { mode: "date" }).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (t) => ({
    pk_rate_limit_backoff: primaryKey({ columns: [t.ip, t.endpoint] }),
    idx_blocked_until: index("idx_blocked_until").on(t.blockedUntil),
  })
);

export type Lead = typeof leads.$inferSelect;
export type NewLead = typeof leads.$inferInsert;
export type BetaInscription = typeof betaInscriptions.$inferSelect;
export type NewBetaInscription = typeof betaInscriptions.$inferInsert;
export type RateLimitRow = typeof rateLimit.$inferSelect;
export type NewRateLimitRow = typeof rateLimit.$inferInsert;
export type RateLimitBackoffRow = typeof rateLimitBackoff.$inferSelect;
export type NewRateLimitBackoffRow = typeof rateLimitBackoff.$inferInsert;
