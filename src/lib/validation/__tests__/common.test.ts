import { describe, it, expect } from "vitest";
import { nameSchema, emailSchema, phoneSchema } from "../common";

describe("nameSchema", () => {
  it("accepts a simple French name", () => {
    const r = nameSchema.safeParse("Jean Dupont");
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toBe("Jean Dupont");
  });

  it("accepts a name with diacritics (François Müller)", () => {
    const r = nameSchema.safeParse("François Müller");
    expect(r.success).toBe(true);
  });

  it("accepts a name with apostrophes (O'Brien)", () => {
    const r = nameSchema.safeParse("O'Brien");
    expect(r.success).toBe(true);
  });

  it("rejects too-short names", () => {
    const r = nameSchema.safeParse("A");
    expect(r.success).toBe(false);
  });

  it("rejects names with HTML / XSS payloads", () => {
    const r = nameSchema.safeParse("<script>alert(1)</script>");
    expect(r.success).toBe(false);
  });

  it("rejects names with digits", () => {
    const r = nameSchema.safeParse("12345");
    expect(r.success).toBe(false);
  });

  it("rejects names longer than 120 chars", () => {
    const r = nameSchema.safeParse("A".repeat(121));
    expect(r.success).toBe(false);
  });

  it("trims surrounding whitespace", () => {
    const r = nameSchema.safeParse("  Jean Dupont  ");
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toBe("Jean Dupont");
  });
});

describe("emailSchema", () => {
  it("accepts a standard email", () => {
    const r = emailSchema.safeParse("jean@acme.fr");
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toBe("jean@acme.fr");
  });

  it("accepts a plus-tagged email with multi-level domain", () => {
    const r = emailSchema.safeParse("marie.martin+tag@sub.example.co.uk");
    expect(r.success).toBe(true);
  });

  it("lowercases the address", () => {
    const r = emailSchema.safeParse("Jean.Dupont@ACME.FR");
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toBe("jean.dupont@acme.fr");
  });

  it("rejects a disposable-domain email", () => {
    const r = emailSchema.safeParse("foo@mailinator.com");
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(
        r.error.issues.some((i) => i.message.includes("jetable"))
      ).toBe(true);
    }
  });

  it("rejects an email without a TLD", () => {
    const r = emailSchema.safeParse("a@b");
    expect(r.success).toBe(false);
  });

  it("rejects an email with an IP literal domain", () => {
    const r = emailSchema.safeParse("[ip]@[127.0.0.1]");
    expect(r.success).toBe(false);
  });

  it("rejects an email with control characters (CRLF injection)", () => {
    const r = emailSchema.safeParse("foo\r\nbar@x.com");
    expect(r.success).toBe(false);
  });

  it("rejects an email shorter than 5 chars", () => {
    const r = emailSchema.safeParse("a@b.");
    expect(r.success).toBe(false);
  });
});

describe("phoneSchema", () => {
  it("accepts a French national number", () => {
    const r = phoneSchema.safeParse("06 12 34 56 78");
    expect(r.success).toBe(true);
  });

  it("accepts an international +33 number", () => {
    const r = phoneSchema.safeParse("+33 6 12 34 56 78");
    expect(r.success).toBe(true);
  });

  it("accepts a 10-digit number with no separator", () => {
    const r = phoneSchema.safeParse("0612345678");
    expect(r.success).toBe(true);
  });

  it("rejects a number that is too short", () => {
    const r = phoneSchema.safeParse("123");
    expect(r.success).toBe(false);
  });

  it("rejects a string with no digits", () => {
    const r = phoneSchema.safeParse("abcdefgh");
    expect(r.success).toBe(false);
  });

  it("rejects a number with control characters", () => {
    const r = phoneSchema.safeParse("+33\r\nfoo");
    expect(r.success).toBe(false);
  });

  it("normalises by stripping non-digit non-plus non-space chars", () => {
    const r = phoneSchema.safeParse("06.12.34.56.78");
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toBe("0612345678");
  });
});
