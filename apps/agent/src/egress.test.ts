import { describe, expect, it } from "vitest";
import {
  isEgressAllowed,
  MAX_EGRESS_HOSTS,
  normaliseEgressHost,
  parseEgressHosts,
  validateEgressHosts,
} from "./egress";

// A LEASH ON WHAT AN AGENT MAY OPEN, so it is tested the way vendor-url.ts
// is: with the shapes a person actually types, and with the one comparison
// this kind of check is classically written wrong.

describe("normaliseEgressHost", () => {
  it("accepts the three things a person would type for one domain", () => {
    expect(normaliseEgressHost("example.com")).toBe("example.com");
    expect(normaliseEgressHost("*.example.com")).toBe("example.com");
    expect(normaliseEgressHost("https://example.com/docs?x=1")).toBe("example.com");
  });

  it("drops a port, because a host is a host", () => {
    expect(normaliseEgressHost("example.com:8443")).toBe("example.com");
  });

  it("lowercases", () => {
    expect(normaliseEgressHost("Example.COM")).toBe("example.com");
  });

  it("refuses something that is not a domain", () => {
    expect(normaliseEgressHost("not a domain")).toBeNull();
    expect(normaliseEgressHost("localhost")).toBeNull();
    expect(normaliseEgressHost("")).toBeNull();
  });
});

describe("isEgressAllowed", () => {
  it("allows everything when no list has been declared", () => {
    // Every agent that browses today was built without this. A column that
    // defaulted to deny-all would switch them off on deploy.
    expect(isEgressAllowed("https://anything.example/", [])).toBe(true);
  });

  it("allows a declared host and its subdomains", () => {
    expect(isEgressAllowed("https://example.com/a", ["example.com"])).toBe(true);
    expect(isEgressAllowed("https://docs.example.com/a", ["example.com"])).toBe(true);
  });

  it("does NOT allow a host that merely ends with the same letters", () => {
    // The classic way this check is written wrong. `notexample.com` ends with
    // `example.com` as a string and is a completely different domain.
    expect(isEgressAllowed("https://notexample.com/", ["example.com"])).toBe(false);
    expect(isEgressAllowed("https://example.com.evil.test/", ["example.com"])).toBe(false);
  });

  it("refuses a URL it cannot parse once a list exists", () => {
    // With no list there is nothing to enforce; with one, a target we cannot
    // identify is not one we can call allowed.
    expect(isEgressAllowed("http ://broken", ["example.com"])).toBe(false);
    expect(isEgressAllowed("http ://broken", [])).toBe(true);
  });
});

describe("parseEgressHosts", () => {
  it("reads a stored list back", () => {
    expect(parseEgressHosts('["example.com","docs.example.org"]')).toEqual([
      "example.com",
      "docs.example.org",
    ]);
  });

  it("treats null, junk and a non-array as unrestricted", () => {
    expect(parseEgressHosts(null)).toEqual([]);
    expect(parseEgressHosts("{not json")).toEqual([]);
    expect(parseEgressHosts('{"a":1}')).toEqual([]);
  });
});

describe("validateEgressHosts", () => {
  it("cleans and de-duplicates", () => {
    const result = validateEgressHosts(["https://Example.com/x", "*.example.com"]);
    expect(result).toEqual({ ok: true, hosts: ["example.com"] });
  });

  it("names the entry it could not read", () => {
    // A malformed entry silently dropped would be an allowlist the builder
    // believes is narrower than it is - the one way this feature could be
    // worse than not having it.
    const result = validateEgressHosts(["example.com", "nonsense"]);
    expect(result).toEqual({ ok: false, error: "'nonsense' is not a domain name" });
  });

  it("refuses a list long enough to mean nothing", () => {
    const many = Array.from({ length: MAX_EGRESS_HOSTS + 1 }, (_, i) => `h${i}.example.com`);
    expect(validateEgressHosts(many).ok).toBe(false);
  });

  it("accepts an empty list as 'unrestricted again'", () => {
    expect(validateEgressHosts([])).toEqual({ ok: true, hosts: [] });
  });
});
