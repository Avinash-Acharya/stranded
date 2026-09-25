import { describe, expect, it } from "vitest";
import {
  MAX_TOOL_ERROR_CHARS,
  describeToolFailure,
  errorText,
  isAuthFailure,
  vendorIdForToolKey,
} from "./agent-tool-failure";

describe("vendorIdForToolKey", () => {
  const connected = ["github", "sentry", "linear-app"];

  it("recovers the vendor from the key the model actually called", () => {
    expect(vendorIdForToolKey("tool_github_search_repositories", connected)).toBe("github");
  });

  it("handles a vendor id whose dashes the key strips", () => {
    expect(vendorIdForToolKey("tool_linearapp_create_issue", connected)).toBe("linear-app");
  });

  it("returns null for a bucket-A tool, which owns no connection", () => {
    for (const t of ["set_context", "search_context", "propose_config"]) {
      expect(vendorIdForToolKey(t, connected)).toBeNull();
    }
  });

  it("returns null when the vendor is not connected to this agent", () => {
    expect(vendorIdForToolKey("tool_notion_search", connected)).toBeNull();
  });

  it("does not match a vendor whose id is only a prefix of the key's", () => {
    // "git" must not claim "tool_github_..." - the separator is part of the
    // match, so this is a non-match rather than a shorter one.
    expect(vendorIdForToolKey("tool_github_x", ["git"])).toBeNull();
  });

  it("prefers the longest id when stripping dashes makes two collide", () => {
    const ids = ["linear", "li-near"];
    expect(vendorIdForToolKey("tool_linear_x", ids)).toBe("li-near");
    // Enumeration order must not decide it.
    expect(vendorIdForToolKey("tool_linear_x", [...ids].reverse())).toBe("li-near");
  });

  it("copes with no connections at all", () => {
    expect(vendorIdForToolKey("tool_github_x", [])).toBeNull();
  });
});

describe("isAuthFailure", () => {
  it("catches what the MCP SDK throws once re-authentication has failed", () => {
    // These are the SDK's own strings (client/middleware.js, auth.js) - the
    // point of the narrow matcher is that these keep working.
    expect(isAuthFailure(new Error("Failed to re-authenticate: invalid_grant"))).toBe(true);
    expect(isAuthFailure(new Error("Authentication failed with result: REDIRECT"))).toBe(true);
    expect(isAuthFailure(new Error("Authentication requires user authorization - redirect initiated"))).toBe(true);
    expect(isAuthFailure(new Error("Authentication failed for https://api.githubcopilot.com/mcp/"))).toBe(true);
  });

  it("catches a bare 401 and the OAuth error codes", () => {
    expect(isAuthFailure(new Error("HTTP 401"))).toBe(true);
    expect(isAuthFailure({ error: "invalid_token" })).toBe(true);
    expect(isAuthFailure("Unauthorized")).toBe(true);
    expect(isAuthFailure(new Error("token expired"))).toBe(true);
  });

  it("leaves an ordinary tool failure alone", () => {
    // The whole point: a missing repo must not mark a working connection
    // broken and put a Reconnect prompt in front of someone.
    expect(isAuthFailure(new Error("Not Found"))).toBe(false);
    expect(isAuthFailure(new Error("Validation failed: query is empty"))).toBe(false);
    expect(isAuthFailure(new Error("API rate limit exceeded"))).toBe(false);
    expect(isAuthFailure(new Error("403 Forbidden"))).toBe(false);
  });

  it("is not fooled by nothing at all", () => {
    expect(isAuthFailure(undefined)).toBe(false);
    expect(isAuthFailure(null)).toBe(false);
    expect(isAuthFailure("")).toBe(false);
  });
});

describe("errorText", () => {
  it("reads every shape a tool can reject with", () => {
    expect(errorText("plain")).toBe("plain");
    expect(errorText(new Error("boom"))).toBe("boom");
    expect(errorText({ message: "from message" })).toBe("from message");
    expect(errorText({ error: "from error" })).toBe("from error");
    expect(errorText({ code: -32603 })).toContain("-32603");
  });

  it("falls back to the name when an Error carries no message", () => {
    expect(errorText(new TypeError())).toBe("TypeError");
  });

  it("survives an object that cannot be serialized", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(() => errorText(circular)).not.toThrow();
  });
});

describe("describeToolFailure", () => {
  const connected = ["github"];

  it("names the vendor and says what to do when the grant is dead", () => {
    const n = describeToolFailure(
      "tool_github_search_repositories",
      new Error("Failed to re-authenticate: invalid_grant"),
      connected,
    );
    expect(n.vendorId).toBe("github");
    expect(n.isAuth).toBe(true);
    expect(n.text).toContain("needs reconnecting");
    expect(n.text).toContain("invalid_grant");
  });

  it("reports an ordinary failure without advice", () => {
    const n = describeToolFailure("tool_github_search_repositories", new Error("Not Found"), connected);
    expect(n.isAuth).toBe(false);
    expect(n.text).toContain("Not Found");
    expect(n.text).not.toContain("reconnect");
  });

  it("never blames a vendor for a bucket-A tool, even on an auth-shaped error", () => {
    // A bucket-A tool has no connection to mark broken; treating this as an
    // auth failure would disable a vendor that had nothing to do with it.
    const n = describeToolFailure("set_context", new Error("401 unauthorized"), connected);
    expect(n.vendorId).toBeNull();
    expect(n.isAuth).toBe(false);
  });

  it("caps a runaway error body", () => {
    const n = describeToolFailure("tool_github_x", new Error("x".repeat(5000)), connected);
    expect(n.text.length).toBeLessThan(MAX_TOOL_ERROR_CHARS + 200);
  });

  it("flattens newlines so one failure stays one line", () => {
    const n = describeToolFailure("tool_github_x", new Error("line one\nline two"), connected);
    expect(n.text).not.toContain("\n");
    expect(n.text).toContain("line one line two");
  });
});

describe("describeToolFailure on a customer's instance", () => {
  it("names the tool and never the vendor's text", () => {
    const n = describeToolFailure(
      "tool_github_search_repositories",
      new Error("failed to search repositories with query 'user:strandedagent': Validation Failed"),
      ["github"],
      true,
    );
    expect(n.text).not.toContain("strandedagent");
    expect(n.text).toContain("search_repositories");
    expect(n.text).toContain("a customer's account");
  });
});
