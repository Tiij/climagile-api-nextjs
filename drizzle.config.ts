import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dialect: "mysql",
  dbCredentials: {
    host: process.env.CLIMAGILE_DB_HOST ?? "localhost",
    port: Number(process.env.CLIMAGILE_DB_PORT ?? 3306),
    user: process.env.CLIMAGILE_DB_USER ?? "clim",
    password: process.env.CLIMAGILE_DB_PASS ?? "",
    database: process.env.CLIMAGILE_DB_NAME ?? "climagile",
    ssl: process.env.CLIMAGILE_DB_SSL === "1" ? { rejectUnauthorized: false } : undefined,
  },
  strict: true,
  verbose: true,
});
