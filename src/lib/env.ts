import { z } from "zod";

/**
 * Runtime environment validation.
 * Loaded once at boot; throws if required prod values are missing.
 *
 * Mirrors the validation logic of the legacy PHP `lib/Env.php` SCHEMA.
 */

const envEnum = z.enum(["dev", "prod", "test"]).default("prod");

const emailSchema = z.string().email("invalid email");

const originsSchema = z
  .string()
  .default("https://climagile.fr")
  .transform((s) =>
    s
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean)
  )
  .pipe(z.array(z.string().regex(/^https?:\/\/[^/:]+(:\d+)?(\/.*)?$/)).min(1));

const hmacSecretSchema = z
  .string()
  .min(16, "HMAC secret must be at least 16 chars")
  .max(256, "HMAC secret too long (max 256)")
  .refine(
    (s) => s.length === 0 || s.length >= 32 || process.env.CLIMAGILE_ENV !== "prod",
    { message: "HMAC secret must be >= 32 chars in prod" }
  );

const boolFromString = z
  .union([z.literal("0"), z.literal("1"), z.literal("true"), z.literal("false")])
  .transform((v) => v === "1" || v === "true");

const intInRange = (min: number, max: number, def?: number) =>
  z
    .string()
    .default(def === undefined ? "" : String(def))
    .transform((v) => (v === "" ? def ?? 0 : Number(v)))
    .pipe(z.number().int().min(min).max(max));

const Schema = z.object({
  CLIMAGILE_ENV: envEnum,
  CLIMAGILE_LOG_FILE: z.string().max(512).default(""),
  CLIMAGILE_LOG_LEVEL: z
    .enum(["trace", "debug", "info", "warn", "error", "fatal"])
    .default("info"),

  // Database
  CLIMAGILE_DB_HOST: z.string().min(1).default("localhost"),
  CLIMAGILE_DB_PORT: intInRange(1, 65535, 3306),
  CLIMAGILE_DB_USER: z.string().min(1).max(32),
  CLIMAGILE_DB_PASS: z.string(),
  CLIMAGILE_DB_NAME: z.string().min(1).max(64).default("climagile"),
  CLIMAGILE_DB_SOCKET: z.string().max(256).default(""),
  CLIMAGILE_DB_SSL: boolFromString.default("0"),

  // CORS
  CLIMAGILE_ALLOWED_ORIGINS: originsSchema,
  CLIMAGILE_TRUSTED_PROXY: boolFromString.default("0"),

  // HMAC
  CLIMAGILE_HMAC_SECRET: hmacSecretSchema,
  CLIMAGILE_HMAC_TOLERANCE: intInRange(30, 3600, 300),
  CLIMAGILE_HMAC_REQUIRED: boolFromString,

  // Email
  CLIMAGILE_LEADS_TO: emailSchema,
  CLIMAGILE_BETA_TO: z
    .string()
    .default("")
    .transform((s) => (s === "" ? process.env.CLIMAGILE_LEADS_TO ?? "" : s))
    .pipe(emailSchema),
  CLIMAGILE_DISABLE_MAIL: boolFromString.default("0"),

  // SMTP
  CLIMAGILE_SMTP_HOST: z.string().default(""),
  CLIMAGILE_SMTP_PORT: intInRange(1, 65535, 587),
  CLIMAGILE_SMTP_SECURE: boolFromString.default("0"),
  CLIMAGILE_SMTP_USER: z.string().default(""),
  CLIMAGILE_SMTP_PASS: z.string().default(""),
  CLIMAGILE_SMTP_FROM: emailSchema.default("noreply@climagile.fr"),
  CLIMAGILE_SMTP_FROM_NAME: z.string().max(120).default("Climagile"),

  // Rate limit
  CLIMAGILE_RATE_LIMIT_LEAD: intInRange(1, 100, 5),
  CLIMAGILE_RATE_LIMIT_BETA: intInRange(1, 100, 3),
  CLIMAGILE_MAX_PAYLOAD_SIZE: intInRange(1024, 1_048_576, 65_536),

  // Misc
  CLIMAGILE_BASE_URL: z
    .string()
    .url()
    .default("https://climagile.fr"),
});

export type Env = z.infer<typeof Schema>;

let cached: Env | null = null;

/**
 * Parse and cache the environment. Throws on invalid config in prod.
 * In dev/test, logs a warning and falls back to defaults where possible.
 */
export function loadEnv(): Env {
  if (cached) return cached;

  const result = Schema.safeParse(process.env);

  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    const isProd = process.env.CLIMAGILE_ENV === "prod";
    if (isProd) {
      throw new Error(
        `[env] Invalid environment configuration (prod):\n${issues}`
      );
    }
    console.warn(`[env] Invalid environment, using defaults where possible:\n${issues}`);
    // In dev, attempt a best-effort parse with relaxed rules
    cached = Schema.parse({
      ...Object.fromEntries(
        Object.keys(Schema.shape).map((k) => [k, process.env[k] ?? ""])
      ),
      CLIMAGILE_ENV: process.env.CLIMAGILE_ENV ?? "dev",
    });
    return cached;
  }

  cached = result.data;

  // Auto: CLIMAGILE_HMAC_REQUIRED = 1 in prod
  if (cached.CLIMAGILE_ENV === "prod" && !process.env.CLIMAGILE_HMAC_REQUIRED) {
    cached = { ...cached, CLIMAGILE_HMAC_REQUIRED: true };
  }

  return cached;
}

export const env = loadEnv();
