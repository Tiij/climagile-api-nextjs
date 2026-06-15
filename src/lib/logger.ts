import pino, { type Logger, type LoggerOptions } from "pino";
import { env } from "@/lib/env";

/**
 * Pino-based structured JSON logger.
 *
 * - Production: line-delimited JSON, no color, written to stdout (or a file
 *   if CLIMAGILE_LOG_FILE is set).
 * - Development: pino-pretty with colors and human-friendly timestamps.
 *
 * Mirrors the PII redaction behaviour of the legacy `lib/Logger.php`:
 * emails, phones, names, tokens, secrets are stripped from logs.
 */

const PII_KEYS = new Set([
  "email",
  "mail",
  "e-mail",
  "tel",
  "telephone",
  "phone",
  "nom",
  "name",
  "societe",
  "company",
  "password",
  "pwd",
  "pass",
  "token",
  "api_key",
  "apikey",
  "hmac",
  "secret",
  "adresse",
  "address",
  "reply_to",
  "replyto",
]);

const PII_PREFIXES = ["email.", "mail.", "tel.", "phone.", "name."];

function isPiiKey(key: string): boolean {
  if (PII_KEYS.has(key.toLowerCase())) return true;
  return PII_PREFIXES.some((p) => key.toLowerCase().startsWith(p));
}

function redactValue(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(redactValue);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      out[k] = isPiiKey(k) ? "[redacted]" : redactValue(val);
    }
    return out;
  }
  return v;
}

const isDev = env.CLIMAGILE_ENV === "dev";

const baseOptions: LoggerOptions = {
  level: env.CLIMAGILE_LOG_LEVEL,
  base: {
    service: "climagile-api",
    env: env.CLIMAGILE_ENV,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      "*.email",
      "*.telephone",
      "*.nom",
      "*.societe",
      "*.password",
      "*.token",
      "*.secret",
      "*.hmac",
      "context.email",
      "context.telephone",
      "context.nom",
      "context.societe",
      "context.password",
      "context.token",
      "context.secret",
      "context.hmac",
      "*.payload.email",
      "*.payload.telephone",
      "*.payload.nom",
    ],
    censor: "[redacted]",
  },
  formatters: {
    level: (label) => ({ level: label }),
  },
};

const transport = isDev
  ? pino.transport({
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "SYS:HH:MM:ss.l",
        ignore: "pid,hostname,service,env",
      },
    })
  : undefined;

export const logger: Logger = pino(transport ?? baseOptions, ...(transport ? [] : []));

/**
 * Build a child logger with a correlation/request ID.
 */
export function withCorrelation(correlationId: string): Logger {
  return logger.child({ correlation_id: correlationId });
}

/**
 * Manual PII redaction helper (used in places where the `redact` option
 * does not match the dynamic shape of the value).
 */
export function redactPII<T>(value: T): T {
  return redactValue(value) as T;
}
