/**
 * Nodemailer transport factory.
 *
 * Reads SMTP env vars (CLIMAGILE_SMTP_*) and produces a configured
 * nodemailer transporter. If no SMTP_HOST is configured, returns `null`
 * (caller should fall back to dry-run).
 *
 * On o2switch shared hosting, setting CLIMAGILE_SMTP_TRANSPORT=sendmail
 * routes mail through the local sendmail binary (no auth, no port).
 */
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

export type TransportKind = "smtp" | "sendmail";

let cached: Transporter | null = null;
let cachedKind: TransportKind | null = null;

function detectKind(): TransportKind {
  const raw = (process.env.CLIMAGILE_SMTP_TRANSPORT ?? "").toLowerCase().trim();
  if (raw === "sendmail") return "sendmail";
  return "smtp";
}

/**
 * Build (and cache) a nodemailer transporter. Returns `null` if no
 * transport is configured.
 */
export function getTransporter(): Transporter | null {
  if (cached) return cached;

  const host = env.CLIMAGILE_SMTP_HOST?.trim() ?? "";

  if (!host) {
    const kind = detectKind();
    if (kind === "sendmail") {
      // o2switch-style: route through local sendmail binary
      const sendmailPath =
        process.env.CLIMAGILE_SMTP_SENDMAIL_PATH?.trim() || "/usr/sbin/sendmail";
      cached = nodemailer.createTransport({
        sendmail: true,
        newline: "unix",
        path: sendmailPath,
      });
      cachedKind = "sendmail";
      logger.info(
        { event: "mail_transport_init", kind: "sendmail", path: sendmailPath },
        "mail transport ready (sendmail)"
      );
      return cached;
    }

    logger.warn(
      { event: "mail_transport_unconfigured" },
      "SMTP not configured (no CLIMAGILE_SMTP_HOST). Mail will be a no-op until configured."
    );
    return null;
  }

  const kind = detectKind();
  if (kind === "sendmail") {
    const sendmailPath =
      process.env.CLIMAGILE_SMTP_SENDMAIL_PATH?.trim() || "/usr/sbin/sendmail";
    cached = nodemailer.createTransport({
      sendmail: true,
      newline: "unix",
      path: sendmailPath,
    });
    cachedKind = "sendmail";
    logger.info(
      { event: "mail_transport_init", kind: "sendmail", path: sendmailPath },
      "mail transport ready (sendmail)"
    );
    return cached;
  }

  cached = nodemailer.createTransport({
    host: env.CLIMAGILE_SMTP_HOST,
    port: env.CLIMAGILE_SMTP_PORT,
    secure: env.CLIMAGILE_SMTP_SECURE, // true => TLS, false => STARTTLS
    auth:
      env.CLIMAGILE_SMTP_USER && env.CLIMAGILE_SMTP_PASS
        ? { user: env.CLIMAGILE_SMTP_USER, pass: env.CLIMAGILE_SMTP_PASS }
        : undefined,
    tls:
      env.CLIMAGILE_SMTP_SECURE
        ? { minVersion: "TLSv1.2" }
        : { rejectUnauthorized: false },
  });
  cachedKind = "smtp";
  logger.info(
    {
      event: "mail_transport_init",
      kind: "smtp",
      host: env.CLIMAGILE_SMTP_HOST,
      port: env.CLIMAGILE_SMTP_PORT,
      secure: env.CLIMAGILE_SMTP_SECURE,
    },
    "mail transport ready (smtp)"
  );
  return cached;
}

/**
 * Reset the cached transporter. Tests-only.
 */
export function _resetTransporter(): void {
  cached = null;
  cachedKind = null;
}

export function _getTransporterKind(): TransportKind | null {
  return cachedKind;
}
