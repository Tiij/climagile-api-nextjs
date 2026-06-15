/**
 * Tests for the email service.
 *
 * Mocks `nodemailer` to assert:
 *  - valid params call sendMail once
 *  - CR/LF/NUL in any sensitive field is rejected
 *  - invalid emails are rejected
 *  - dry-run paths (CLIMAGILE_DISABLE_MAIL or no transporter) return true without sendMail
 *  - success / failure are logged
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// --- mocks must be declared before importing the SUT ---

// vi.hoisted is required so vi.mock factories can reference the same object.
const mocks = vi.hoisted(() => {
  const sendMailMock = vi.fn();
  const createTransportMock = vi.fn(() => ({ sendMail: sendMailMock }));
  const infoMock = vi.fn();
  const warnMock = vi.fn();
  const envMock = {
    CLIMAGILE_DISABLE_MAIL: false,
    CLIMAGILE_SMTP_HOST: "smtp.example.com",
    CLIMAGILE_SMTP_PORT: 587,
    CLIMAGILE_SMTP_SECURE: false,
    CLIMAGILE_SMTP_USER: "user",
    CLIMAGILE_SMTP_PASS: "pass",
    CLIMAGILE_SMTP_FROM: "noreply@climagile.fr",
    CLIMAGILE_SMTP_FROM_NAME: "Climagile",
    CLIMAGILE_ENV: "test",
    CLIMAGILE_LOG_LEVEL: "info",
  };
  return { sendMailMock, createTransportMock, infoMock, warnMock, envMock };
});

vi.mock("nodemailer", () => ({
  default: {
    createTransport: (...args: unknown[]) =>
      (mocks.createTransportMock as unknown as (...a: unknown[]) => unknown)(...args),
  },
}));

vi.mock("@/lib/env", () => ({
  env: mocks.envMock,
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: (...args: unknown[]) => mocks.infoMock(...args),
    warn: (...args: unknown[]) => mocks.warnMock(...args),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
    trace: vi.fn(),
    child: vi.fn(),
  },
}));

import { sendLeadNotification, sendBetaNotification } from "../service";
import { _resetTransporter, _getTransporterKind } from "../transport";

describe("email service", () => {
  beforeEach(() => {
    mocks.sendMailMock.mockReset();
    mocks.createTransportMock.mockClear();
    mocks.infoMock.mockReset();
    mocks.warnMock.mockReset();
    _resetTransporter();
    // Reset env mock to defaults
    mocks.envMock.CLIMAGILE_DISABLE_MAIL = false;
    mocks.envMock.CLIMAGILE_SMTP_HOST = "smtp.example.com";
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sends mail with valid params and calls transporter.sendMail once", async () => {
    mocks.sendMailMock.mockResolvedValueOnce({ messageId: "abc" });

    const ok = await sendLeadNotification(
      "to@example.com",
      "Subject",
      "Body text",
      "reply@example.com"
    );

    expect(ok).toBe(true);
    expect(mocks.sendMailMock).toHaveBeenCalledTimes(1);
    expect(mocks.sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "noreply@climagile.fr",
        to: "to@example.com",
        subject: "Subject",
        text: "Body text",
        replyTo: "reply@example.com",
      })
    );
    expect(mocks.infoMock).toHaveBeenCalledWith(
      expect.objectContaining({ event: "mail_sent" }),
      expect.any(String)
    );
  });

  it("rejects when 'to' contains a carriage return (header injection)", async () => {
    const ok = await sendLeadNotification(
      "to@example.com\r\nBcc: attacker@evil.com",
      "Subj",
      "Body",
      "reply@example.com"
    );

    expect(ok).toBe(false);
    expect(mocks.sendMailMock).not.toHaveBeenCalled();
    expect(mocks.warnMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "mail_rejected_header_injection",
        field: "to",
      }),
      expect.any(String)
    );
  });

  it("rejects when 'subject' contains a line feed (header injection)", async () => {
    const ok = await sendBetaNotification(
      "to@example.com",
      "Subj\nInjected: yes",
      "Body",
      "reply@example.com"
    );

    expect(ok).toBe(false);
    expect(mocks.sendMailMock).not.toHaveBeenCalled();
    expect(mocks.warnMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "mail_rejected_header_injection",
        field: "subject",
      }),
      expect.any(String)
    );
  });

  it("rejects when 'replyTo' contains a NUL byte (header injection)", async () => {
    const ok = await sendLeadNotification(
      "to@example.com",
      "Subj",
      "Body",
      "reply@example.com\0Bcc: x@y.com"
    );

    expect(ok).toBe(false);
    expect(mocks.sendMailMock).not.toHaveBeenCalled();
    expect(mocks.warnMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "mail_rejected_header_injection",
        field: "replyTo",
      }),
      expect.any(String)
    );
  });

  it("rejects when 'to' is not a valid email", async () => {
    const ok = await sendLeadNotification(
      "not-an-email",
      "Subj",
      "Body",
      "reply@example.com"
    );

    expect(ok).toBe(false);
    expect(mocks.sendMailMock).not.toHaveBeenCalled();
    expect(mocks.warnMock).toHaveBeenCalledWith(
      expect.objectContaining({ event: "mail_rejected_invalid_to" }),
      expect.any(String)
    );
  });

  it("returns true and skips sendMail when CLIMAGILE_DISABLE_MAIL=1 (dry-run)", async () => {
    mocks.envMock.CLIMAGILE_DISABLE_MAIL = true;

    const ok = await sendLeadNotification(
      "to@example.com",
      "Subj",
      "Body",
      "reply@example.com"
    );

    expect(ok).toBe(true);
    expect(mocks.sendMailMock).not.toHaveBeenCalled();
    expect(mocks.infoMock).toHaveBeenCalledWith(
      expect.objectContaining({ event: "mail_dry_run" }),
      expect.any(String)
    );
  });

  it("returns true (dry-run) and skips sendMail when no transporter is configured", async () => {
    // Simulate "no SMTP host" by clearing it in the env mock
    mocks.envMock.CLIMAGILE_SMTP_HOST = "";
    _resetTransporter();

    const ok = await sendLeadNotification(
      "to@example.com",
      "Subj",
      "Body",
      "reply@example.com"
    );

    expect(ok).toBe(true);
    expect(mocks.sendMailMock).not.toHaveBeenCalled();
    expect(mocks.infoMock).toHaveBeenCalledWith(
      expect.objectContaining({ event: "mail_dry_run" }),
      expect.any(String)
    );
  });

  it("returns false and logs warning when transporter.sendMail throws", async () => {
    mocks.sendMailMock.mockRejectedValueOnce(new Error("smtp down"));

    const ok = await sendLeadNotification(
      "to@example.com",
      "Subj",
      "Body",
      "reply@example.com"
    );

    expect(ok).toBe(false);
    expect(mocks.sendMailMock).toHaveBeenCalledTimes(1);
    expect(mocks.warnMock).toHaveBeenCalledWith(
      expect.objectContaining({ event: "mail_failed" }),
      expect.any(String)
    );
  });

  it("sendBetaNotification uses 'beta_notification' purpose tag", async () => {
    mocks.sendMailMock.mockResolvedValueOnce({ messageId: "abc" });

    const ok = await sendBetaNotification(
      "to@example.com",
      "Subj",
      "Body",
      "reply@example.com"
    );

    expect(ok).toBe(true);
    expect(mocks.infoMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "mail_sent",
        purpose: "beta_notification",
      }),
      expect.any(String)
    );
  });

  it("transporter kind is null until getTransporter() is called", () => {
    _resetTransporter();
    expect(_getTransporterKind()).toBeNull();
  });
});
