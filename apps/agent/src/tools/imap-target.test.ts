import { describe, expect, it } from "vitest";
import { rejectUnsafeImapTarget } from "./bucket-a-credentials";

// A pasted IMAP host becomes a raw TCP destination via cloudflare:sockets'
// connect(). These are the cases that decide whether a credential field is
// also a socket API.
describe("rejectUnsafeImapTarget", () => {
  it("accepts a real mailbox host on either IMAP port", () => {
    expect(rejectUnsafeImapTarget("imap.gmail.com", 993)).toBeNull();
    expect(rejectUnsafeImapTarget("imap.fastmail.com", 143)).toBeNull();
    expect(rejectUnsafeImapTarget("mail.self-hosted.example", 993)).toBeNull();
  });

  it("normalises case and surrounding whitespace rather than rejecting on it", () => {
    expect(rejectUnsafeImapTarget("  IMAP.Gmail.COM  ", 993)).toBeNull();
  });

  it("blocks loopback, private and link-local targets", () => {
    for (const host of [
      "localhost",
      "127.0.0.1",
      "0.0.0.0",
      "10.0.0.5",
      "192.168.1.1",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.254",
      "metadata.google.internal",
    ]) {
      expect(rejectUnsafeImapTarget(host, 993)).toBe(
        "host points at a private, loopback, or link-local address",
      );
    }
  });

  it("REGRESSION: does not reject public hosts that merely start with a private prefix", () => {
    // The first version of this check was a regex whose dots were unescaped,
    // so `10.` matched `10mail.com`. That fails closed on a real customer's
    // mailbox, which is a worse outcome than the hole it was closing.
    for (const host of ["10mail.com", "127mail.example", "172x16.example", "192x168.example"]) {
      expect(rejectUnsafeImapTarget(host, 993)).toBeNull();
    }
  });

  it("treats 172.0-15 and 172.32+ as public - only 172.16-31 is private", () => {
    expect(rejectUnsafeImapTarget("172.15.0.1", 993)).toBeNull();
    expect(rejectUnsafeImapTarget("172.32.0.1", 993)).toBeNull();
  });

  it("rejects anything that is not a bare hostname", () => {
    for (const host of [
      "https://imap.example.com",
      "imap.example.com/path",
      "imap.example.com:993",
      "user:pass@imap.example.com",
      "imap example com",
      "",
    ]) {
      expect(rejectUnsafeImapTarget(host, 993)).not.toBeNull();
    }
  });

  it("allows only real IMAP ports, so the field can't reach another service", () => {
    for (const port of [22, 80, 443, 3306, 6379, 11211, 0]) {
      expect(rejectUnsafeImapTarget("imap.example.com", port)).toBe(
        "port must be 993 (TLS) or 143",
      );
    }
  });
});
