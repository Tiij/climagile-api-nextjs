import { describe, it, expect } from "vitest";
import {
  signHmac,
  parseSignatureHeader,
  verifyHmac,
} from "@/lib/hmac";

const SECRET = "test-secret-32-chars-min-AAAAA";

describe("signHmac", () => {
  it("produces a header in the format t=<digits>,v1=<64hex>", () => {
    const header = signHmac(SECRET, '{"foo":"bar"}', 1_700_000_000);
    expect(header).toMatch(/^t=\d+,v1=[a-f0-9]{64}$/);
    expect(header).toBe(`t=1700000000,v1=${"0".repeat(64)}`.slice(0, 11) + header.slice(11));
  });

  it("uses the provided timestamp verbatim", () => {
    const header = signHmac(SECRET, "{}", 1_700_000_000);
    expect(header.startsWith("t=1700000000,v1=")).toBe(true);
  });

  it("produces different signatures for different timestamps", () => {
    const a = signHmac(SECRET, "x", 1_700_000_000);
    const b = signHmac(SECRET, "x", 1_700_000_001);
    expect(a).not.toBe(b);
  });

  it("produces different signatures for different secrets", () => {
    const a = signHmac(SECRET, "x", 1_700_000_000);
    const b = signHmac("a-different-secret-of-32-chars", "x", 1_700_000_000);
    expect(a).not.toBe(b);
  });

  it("produces different signatures for different bodies", () => {
    const a = signHmac(SECRET, "foo", 1_700_000_000);
    const b = signHmac(SECRET, "bar", 1_700_000_000);
    expect(a).not.toBe(b);
  });
});

describe("parseSignatureHeader", () => {
  it("parses a well-formed header", () => {
    const header = signHmac(SECRET, "{}", 1_700_000_000);
    const parsed = parseSignatureHeader(header);
    expect(parsed).toEqual({ t: 1_700_000_000, v1: expect.stringMatching(/^[a-f0-9]{64}$/) });
  });

  it("rejects a header without v1", () => {
    expect(parseSignatureHeader("t=1700000000")).toBeNull();
  });

  it("rejects a header without t", () => {
    expect(parseSignatureHeader("v1=deadbeef")).toBeNull();
  });

  it("rejects a non-numeric t", () => {
    expect(parseSignatureHeader("t=abc,v1=" + "0".repeat(64))).toBeNull();
  });

  it("rejects a non-hex v1", () => {
    expect(parseSignatureHeader("t=1700000000,v1=zzzz" + "0".repeat(60))).toBeNull();
  });

  it("rejects a v1 of wrong length", () => {
    expect(parseSignatureHeader("t=1700000000,v1=deadbeef")).toBeNull();
  });
});

describe("verifyHmac", () => {
  it("accepts a valid signature within tolerance", () => {
    const ts = 1_700_000_000;
    const body = '{"email":"a@b.c"}';
    const header = signHmac(SECRET, body, ts);
    const res = verifyHmac(SECRET, body, header, 300, ts);
    expect(res).toEqual({ ok: true });
  });

  it("rejects a signature whose timestamp is outside the tolerance", () => {
    const ts = 1_700_000_000;
    const body = '{"email":"a@b.c"}';
    const header = signHmac(SECRET, body, ts);
    // 1 hour later, tolerance = 5 minutes
    const res = verifyHmac(SECRET, body, header, 300, ts + 3600);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("timestamp_out_of_range");
  });

  it("rejects a signature with a single character flipped in v1", () => {
    const ts = 1_700_000_000;
    const body = '{"x":1}';
    const header = signHmac(SECRET, body, ts);
    // Flip the first hex char of v1
    const tampered = header.replace(/v1=[a-f0-9]/, (m) => {
      const ch = m[m.length - 1]!;
      const flipped = ch === "0" ? "1" : "0";
      return `v1=${flipped}`;
    });
    const res = verifyHmac(SECRET, body, tampered, 300, ts);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("invalid_signature");
  });

  it("rejects a malformed header (no v1=)", () => {
    const res = verifyHmac(SECRET, "x", "t=1700000000", 300, 1_700_000_000);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("malformed_signature");
  });

  it("rejects a non-hex v1", () => {
    const bad = `t=1700000000,v1=${"Z".repeat(64)}`;
    const res = verifyHmac(SECRET, "x", bad, 300, 1_700_000_000);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("malformed_signature");
  });

  it("rejects when the body has been tampered with", () => {
    const ts = 1_700_000_000;
    const header = signHmac(SECRET, '{"a":1}', ts);
    const res = verifyHmac(SECRET, '{"a":2}', header, 300, ts);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("invalid_signature");
  });

  it("rejects when the secret is wrong", () => {
    const ts = 1_700_000_000;
    const header = signHmac(SECRET, "{}", ts);
    const res = verifyHmac("another-secret-of-32-chars-AAA", "{}", header, 300, ts);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("invalid_signature");
  });

  it("accepts a signature exactly at the tolerance edge", () => {
    const ts = 1_700_000_000;
    const body = "{}";
    const header = signHmac(SECRET, body, ts);
    const res = verifyHmac(SECRET, body, header, 300, ts + 300);
    expect(res).toEqual({ ok: true });
  });

  it("rejects a signature one second beyond the tolerance edge", () => {
    const ts = 1_700_000_000;
    const body = "{}";
    const header = signHmac(SECRET, body, ts);
    const res = verifyHmac(SECRET, body, header, 300, ts + 301);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("timestamp_out_of_range");
  });
});
