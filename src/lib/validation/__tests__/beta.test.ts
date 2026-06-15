import { describe, it, expect } from "vitest";
import { betaInscriptionSchema } from "../beta";

describe("betaInscriptionSchema", () => {
  it("accepts a valid email", () => {
    const r = betaInscriptionSchema.safeParse({
      email: "marie@example.fr",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.email).toBe("marie@example.fr");
    }
  });

  it("rejects an invalid email", () => {
    const r = betaInscriptionSchema.safeParse({
      email: "not-an-email",
    });
    expect(r.success).toBe(false);
  });

  it("rejects a disposable-domain email", () => {
    const r = betaInscriptionSchema.safeParse({
      email: "foo@yopmail.com",
    });
    expect(r.success).toBe(false);
  });

  it("applies default values for source and platform", () => {
    const r = betaInscriptionSchema.safeParse({
      email: "marie@example.fr",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.source).toBe("cta-install-appli");
      expect(r.data.platform).toBe("web");
    }
  });

  it("allows overriding the source and platform", () => {
    const r = betaInscriptionSchema.safeParse({
      email: "marie@example.fr",
      source: "newsletter-footer",
      platform: "ios",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.source).toBe("newsletter-footer");
      expect(r.data.platform).toBe("ios");
    }
  });

  it("rejects an email with control characters", () => {
    const r = betaInscriptionSchema.safeParse({
      email: "foo\r\nbar@example.com",
    });
    expect(r.success).toBe(false);
  });
});
