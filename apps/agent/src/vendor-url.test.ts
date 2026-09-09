import { describe, expect, it } from "vitest";
import { rejectUnsafeVendorUrl } from "./vendor-url";

// This guards two things: a custom MCP server URL this Worker connects to,
// and a custom LLM provider's baseURL, which this Worker sends the team's own
// API key to. The second is why these tests exist at all - a URL that goes
// somewhere unintended there leaks a credential.

const ok = (url: string) => expect(rejectUnsafeVendorUrl(url)).toBeNull();
const blocked = (url: string) =>
  expect(rejectUnsafeVendorUrl(url)).toBe(
    "points at a private, loopback, or link-local address",
  );

describe("rejectUnsafeVendorUrl", () => {
  it.each([
    "https://mcp.sentry.dev/mcp",
    "https://api.githubcopilot.com/mcp/",
    "https://example.com:8443/mcp",
    "https://1.1.1.1/mcp",
    "https://8.8.8.8/",
    // Not private despite looking adjacent: 172.15 and 172.32 sit outside
    // 172.16.0.0/12, and 100.63 / 100.128 outside the CGNAT block. A guard
    // that over-blocks these would refuse real public addresses.
    "https://172.15.0.1/mcp",
    "https://172.32.0.1/mcp",
    "https://100.63.255.255/mcp",
    "https://100.128.0.1/mcp",
    "https://11.0.0.1/mcp",
    "https://9.255.255.255/mcp",
  ])("allows %s", ok);

  it.each([
    "http://example.com/mcp",
    "ftp://example.com/mcp",
    "file:///etc/passwd",
    // A Worker cannot open one of these anyway; the point is that the error
    // says "must be an https:// URL" rather than falling through to a
    // hostname check that would pass it.
    "ws://example.com/mcp",
  ])("rejects non-https %s", (url) => {
    expect(rejectUnsafeVendorUrl(url)).toBe("must be an https:// URL");
  });

  it("rejects a string that is not a URL at all", () => {
    expect(rejectUnsafeVendorUrl("not a url")).toBe("not a valid URL");
    expect(rejectUnsafeVendorUrl("")).toBe("not a valid URL");
  });

  it.each([
    "https://localhost/mcp",
    "https://localhost:8787/mcp",
    "https://api.localhost/mcp",
    "https://127.0.0.1/mcp",
    "https://127.1.2.3/mcp",
    "https://0.0.0.0/mcp",
    "https://10.0.0.5/mcp",
    "https://192.168.1.1/mcp",
    "https://172.16.0.1/mcp",
    "https://172.31.255.255/mcp",
    "https://100.64.0.1/mcp",
    "https://metadata.google.internal/computeMetadata/v1/",
  ])("blocks %s", blocked);

  // The link-local range, and specifically the address every cloud provider
  // serves instance credentials from.
  it("blocks the cloud metadata address", () => {
    blocked("https://169.254.169.254/latest/meta-data/");
    blocked("https://169.254.0.1/");
  });

  // The regression this file was written for. `new URL("https://[::1]/")`
  // has hostname "[::1]" - brackets included - so the pre-9 Sep 2026 check
  // `host === "::1"` matched nothing and IPv6 loopback sailed through a
  // function whose entire job was to stop it.
  it.each([
    "https://[::1]/mcp",
    "https://[::1]:8787/mcp",
    "https://[::]/mcp",
  ])("blocks IPv6 loopback/unspecified %s (the bracket bug)", blocked);

  it.each([
    "https://[fc00::1]/mcp",
    "https://[fd12:3456:789a::1]/mcp",
    "https://[fe80::1]/mcp",
    "https://[febf::1]/mcp",
  ])("blocks IPv6 unique-local and link-local %s", blocked);

  it.each([
    "https://[::ffff:127.0.0.1]/mcp",
    "https://[::ffff:10.0.0.1]/mcp",
    "https://[::ffff:169.254.169.254]/mcp",
  ])("blocks IPv4-mapped IPv6 %s", blocked);

  it("still allows a routable IPv6 address", () => {
    ok("https://[2606:4700:4700::1111]/mcp");
  });

  // Case and trailing-dot forms of the same name. `URL` lowercases the
  // hostname itself, which is why the function can compare lowercase - this
  // pins that assumption rather than trusting it.
  it("normalises case before matching", () => {
    blocked("https://LOCALHOST/mcp");
    blocked("https://LocalHost:9000/mcp");
  });

  // Documented limitation, asserted so nobody mistakes it for coverage: this
  // checks the URL as written and never resolves a name. A hostname pointing
  // at a private address is accepted. See the module comment for why that is
  // tolerable on Workers (public-internet egress only) and what would make it
  // stop being tolerable.
  it("does NOT catch a public name that resolves privately - known and accepted", () => {
    ok("https://localtest.me/mcp");
  });
});
