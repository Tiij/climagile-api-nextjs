import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { env } from "@/lib/env";
import * as schema from "@/lib/db/schema";

/**
 * Singleton Drizzle/MySQL2 client.
 * On o2switch, prefer a UNIX socket (set CLIMAGILE_DB_SOCKET) for performance.
 */

declare global {
  // eslint-disable-next-line no-var
  var __climagilePool: mysql.Pool | undefined;
}

function createPool(): mysql.Pool {
  const useSocket = env.CLIMAGILE_DB_SOCKET.length > 0;
  return mysql.createPool({
    host: useSocket ? undefined : env.CLIMAGILE_DB_HOST,
    port: useSocket ? undefined : env.CLIMAGILE_DB_PORT,
    socketPath: useSocket ? env.CLIMAGILE_DB_SOCKET : undefined,
    user: env.CLIMAGILE_DB_USER,
    password: env.CLIMAGILE_DB_PASS,
    database: env.CLIMAGILE_DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10_000,
    ssl: env.CLIMAGILE_DB_SSL
      ? { rejectUnauthorized: false }
      : undefined,
    charset: "utf8mb4",
    timezone: "Z",
    dateStrings: false,
    multipleStatements: false,
  });
}

const pool: mysql.Pool = global.__climagilePool ?? createPool();
if (env.CLIMAGILE_ENV !== "prod") {
  global.__climagilePool = pool;
}

export const db = drizzle(pool, { schema, mode: "default" });
export type DB = typeof db;
export { schema };
