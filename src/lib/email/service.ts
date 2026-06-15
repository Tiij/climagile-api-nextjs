/**
 * Email service — Nodemailer wrapper with:
 *  - anti header-injection (RFC 5322): reject if to/subject/replyTo contain CR/LF/NUL
 *  - email validation (zod)
 *  - dry-run when CLIMAGILE_DISABLE_MAIL=1 or no transporter is configured
 *  - structured logging (success/failure)
 *
 * Mirrors the legacy PHP `Mailer::send*` API.
 */
import { z } from "zod";
import nodemailer from "nodemailer";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getTransporter } from "./transport";

const FROM_ADDRESS = "noreply@climagile.fr";

const emailSchema = z.string().email();
const HEADER_INJECTION_RE = /[\r\n\0]/;

const SAFE_FIELDS = ["to", "subject", "replyTo"] as const;
type SafeField = (typeof SAFE_FIELDS)[number];

function rejectIfInjection(
  purpose: string,
  to: string,
  subject: string,
  replyTo: string
): SafeField | null {
  if (HEADER_INJECTION_RE.test(to)) return "to";
  if (HEADER_INJECTION_RE.test(subject)) return "subject";
  if (HEADER_INJECTION_RE.test(replyTo)) return "replyTo";
  return null;
}

interface SendArgs {
  to: string;
  subject: string;
  body: string;
  replyTo: string;
  purpose: string;
}

async function send({
  to,
  subject,
  body,
  replyTo,
  purpose,
}: SendArgs): Promise<boolean> {
  // === Dry-run (tests / disabled) ===
  if (env.CLIMAGILE_DISABLE_MAIL) {
    logger.info(
      {
        event: "mail_dry_run",
        purpose,
        to_domain: toDomain(to),
        body_length: body.length,
      },
      "mail dry-run"
    );
    return true;
  }

  // === Anti header-injection ===
  const bad = rejectIfInjection(purpose, to, subject, replyTo);
  if (bad) {
    logger.warn(
      { event: "mail_rejected_header_injection", purpose, field: bad },
      "mail rejected: header injection"
    );
    return false;
  }

  // === Email validation ===
  if (!emailSchema.safeParse(to).success) {
    logger.warn(
      { event: "mail_rejected_invalid_to", purpose, to: "[redacted]" },
      "mail rejected: invalid to"
    );
    return false;
  }
  if (!emailSchema.safeParse(replyTo).success) {
    logger.warn(
      { event: "mail_rejected_invalid_replyTo", purpose, replyTo: "[redacted]" },
      "mail rejected: invalid replyTo"
    );
    return false;
  }

  // === Transporter ===
  const transporter = getTransporter();
  if (!transporter) {
    logger.info(
      {
        event: "mail_dry_run",
        purpose,
        reason: "no_transporter",
        to_domain: toDomain(to),
        body_length: body.length,
      },
      "mail dry-run (no transporter)"
    );
    return true;
  }

  // === Send ===
  try {
    await transporter.sendMail({
      from: FROM_ADDRESS,
      to,
      subject,
      text: body,
      replyTo,
    });
    logger.info(
      { event: "mail_sent", purpose, to_domain: toDomain(to) },
      "mail sent"
    );
    return true;
  } catch (err) {
    logger.warn(
      {
        event: "mail_failed",
        purpose,
        to_domain: toDomain(to),
        err: err instanceof Error ? err.message : String(err),
      },
      "mail failed"
    );
    return false;
  }
}

function toDomain(email: string): string {
  const at = email.lastIndexOf("@");
  return at >= 0 ? email.slice(at + 1) : "(unknown)";
}

export async function sendLeadNotification(
  to: string,
  subject: string,
  body: string,
  replyTo: string
): Promise<boolean> {
  return send({ to, subject, body, replyTo, purpose: "lead_notification" });
}

export async function sendBetaNotification(
  to: string,
  subject: string,
  body: string,
  replyTo: string
): Promise<boolean> {
  return send({ to, subject, body, replyTo, purpose: "beta_notification" });
}

/**
 * Re-export the underlying send function for tests and advanced callers.
 */
export const _internal = { send, FROM_ADDRESS, HEADER_INJECTION_RE, emailSchema };
export { nodemailer };
