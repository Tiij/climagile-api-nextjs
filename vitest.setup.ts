// Vitest setup — runs before each test file is loaded.
// Provides the env vars that the strict @/lib/env schema expects so that
// importing the env module (transitively) does not throw.
process.env.CLIMAGILE_ENV = process.env.CLIMAGILE_ENV ?? "dev";
process.env.CLIMAGILE_TRUSTED_PROXY = process.env.CLIMAGILE_TRUSTED_PROXY ?? "1";
process.env.CLIMAGILE_SMTP_SECURE = process.env.CLIMAGILE_SMTP_SECURE ?? "0";
process.env.CLIMAGILE_SMTP_FROM =
  process.env.CLIMAGILE_SMTP_FROM ?? "noreply@climagile.fr";
process.env.CLIMAGILE_BASE_URL =
  process.env.CLIMAGILE_BASE_URL ?? "https://climagile.fr";
process.env.CLIMAGILE_LEADS_TO =
  process.env.CLIMAGILE_LEADS_TO ?? "test@example.com";
process.env.CLIMAGILE_BETA_TO =
  process.env.CLIMAGILE_BETA_TO ?? "test@example.com";
process.env.CLIMAGILE_DB_USER = process.env.CLIMAGILE_DB_USER ?? "clim";
process.env.CLIMAGILE_DB_PASS = process.env.CLIMAGILE_DB_PASS ?? "test";
process.env.CLIMAGILE_HMAC_SECRET =
  process.env.CLIMAGILE_HMAC_SECRET ?? "test-secret-32-chars-min-AAAAAA";
process.env.CLIMAGILE_HMAC_TOLERANCE =
  process.env.CLIMAGILE_HMAC_TOLERANCE ?? "300";
process.env.CLIMAGILE_HMAC_REQUIRED = process.env.CLIMAGILE_HMAC_REQUIRED ?? "0";
