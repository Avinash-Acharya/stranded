import { describe, expect, it } from "vitest";
import { isMcpRegistrationRequest, registrationRefusal } from "./mcp-registration";

function post(url: string, method = "POST") {
  return new Request(url, { method });
}

describe("isMcpRegistrationRequest", () => {
  it("matches the DCR endpoint", () => {
    expect(isMcpRegistrationRequest(post("https://stranded.page/api/auth/mcp/register"))).toBe(true);
  });

  it("keeps matching if better-auth's basePath ever moves off /api/auth", () => {
    expect(isMcpRegistrationRequest(post("https://stranded.page/auth/mcp/register"))).toBe(true);
  });

  it("leaves every other better-auth route alone", () => {
    // The blanket-limiter decision is deliberately NOT being made here
    // (wrangler.jsonc) - sign-in, callback and token must pass through
    // untouched, or an OAuth round trip starts failing under normal use.
    for (const path of [
      "/api/auth/sign-in/social",
      "/api/auth/callback/google",
      "/api/auth/mcp/authorize",
      "/api/auth/mcp/token",
      "/api/auth/organization/create",
      "/api/auth/get-session",
    ]) {
      expect(isMcpRegistrationRequest(post(`https://stranded.page${path}`))).toBe(false);
    }
  });

  it("ignores a GET to the same path - only the insert needs guarding", () => {
    expect(
      isMcpRegistrationRequest(post("https://stranded.page/api/auth/mcp/register", "GET")),
    ).toBe(false);
  });

  it("is not fooled by the path appearing in a query string", () => {
    expect(
      isMcpRegistrationRequest(post("https://stranded.page/api/auth/sign-in?x=/mcp/register")),
    ).toBe(false);
  });
});

describe("registrationRefusal", () => {
  it("answers in the RFC 7591 error shape an MCP client can parse", () => {
    for (const reason of ["rate-limited", "at-capacity"] as const) {
      const refusal = registrationRefusal(reason);
      expect(refusal.body.error).toBe("temporarily_unavailable");
      expect(refusal.body.error_description.length).toBeGreaterThan(0);
    }
  });

  it("distinguishes retry-in-a-minute from ask-a-human", () => {
    expect(registrationRefusal("rate-limited").status).toBe(429);
    expect(registrationRefusal("at-capacity").status).toBe(503);
  });
});
