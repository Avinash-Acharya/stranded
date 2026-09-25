// Twin of apps/web/src/lib/analytics.test.ts - see analytics.ts's header for
// why the module is duplicated across the two Workers. Change one, change the
// other.
import { describe, expect, it } from "vitest";
import {
  MAX_PROPERTY_LENGTH,
  UNKNOWN_ENVIRONMENT,
  analyticsEnabled,
  environmentOf,
  buildCaptureBody,
  buildGroupIdentifyBody,
  emailErrorCode,
  sanitizeProperties,
} from "./analytics";

const TS = "2026-08-31T12:00:00.000Z";

describe("sanitizeProperties", () => {
  it("keeps the dimensions events are actually made of", () => {
    expect(
      sanitizeProperties({
        kind: "scheduled",
        durationMs: 1234,
        isError: false,
        toolNames: ["search_knowledge", "get_activity"],
      }),
    ).toEqual({
      kind: "scheduled",
      durationMs: 1234,
      isError: false,
      toolNames: ["search_knowledge", "get_activity"],
    });
  });

  it("drops a long string rather than truncating it", () => {
    // The whole point: a truncated chat message is still a chat message, so
    // there is no safe prefix to keep.
    const message = "x".repeat(MAX_PROPERTY_LENGTH + 1);
    expect(sanitizeProperties({ userText: message })).toEqual({});
  });

  it("keeps a string exactly at the limit", () => {
    const id = "x".repeat(MAX_PROPERTY_LENGTH);
    expect(sanitizeProperties({ id })).toEqual({ id });
  });

  it("drops objects and nested arrays outright", () => {
    expect(
      sanitizeProperties({
        parameters: { query: "who owns billing" },
        matrix: [["a"]],
        response: { content: [{ type: "text", text: "..." }] },
      }),
    ).toEqual({});
  });

  it("drops empty strings, null, undefined and non-finite numbers", () => {
    expect(
      sanitizeProperties({ a: "", b: null, c: undefined, d: NaN, e: Infinity }),
    ).toEqual({});
  });

  it("drops an over-long array and an array holding a long string", () => {
    expect(sanitizeProperties({ names: Array(51).fill("t") })).toEqual({});
    expect(sanitizeProperties({ names: ["ok", "y".repeat(MAX_PROPERTY_LENGTH + 1)] })).toEqual({});
  });
});

describe("buildCaptureBody", () => {
  it("sends the team as a PostHog group, so retention is readable per team", () => {
    const body = JSON.parse(
      buildCaptureBody(
        "phc_test",
        "stranded-agent",
        "production",
        { event: "agent_turn_completed", distinctId: "u_1", teamId: "org_1", properties: { kind: "chat" } },
        TS,
      ),
    );
    expect(body).toEqual({
      api_key: "phc_test",
      event: "agent_turn_completed",
      distinct_id: "u_1",
      properties: {
        kind: "chat",
        $lib: "stranded-agent",
        $groups: { team: "org_1" },
        environment: "production",
      },
      timestamp: TS,
    });
  });

  it("omits $groups entirely when there is no team", () => {
    const body = JSON.parse(
      buildCaptureBody("phc_test", "stranded-web", "production", { event: "user_signed_up", distinctId: "u_1" }, TS),
    );
    expect(body.properties.$groups).toBeUndefined();
  });

  it("sanitizes on the way out, so a leaky call site cannot ship content", () => {
    const body = JSON.parse(
      buildCaptureBody(
        "phc_test",
        "stranded-agent",
        "production",
        {
          event: "agent_turn_completed",
          distinctId: "u_1",
          properties: { assistantText: "y".repeat(500), toolCallCount: 2 },
        },
        TS,
      ),
    );
    expect(body.properties.assistantText).toBeUndefined();
    expect(body.properties.toolCallCount).toBe(2);
  });
});

describe("buildGroupIdentifyBody", () => {
  it("sets properties on the team group, not on the person", () => {
    const body = JSON.parse(
      buildGroupIdentifyBody("phc_test", "stranded-web", "preview", "u_1", { type: "team", key: "org_1" }, { agentCount: 2 }, TS),
    );
    expect(body.event).toBe("$groupidentify");
    expect(body.properties.$group_type).toBe("team");
    expect(body.properties.$group_key).toBe("org_1");
    expect(body.properties.$group_set).toEqual({ agentCount: 2, environment: "preview" });
  });
});

describe("emailErrorCode", () => {
  it("keeps a code and never the message", () => {
    expect(emailErrorCode(Object.assign(new Error("bad to: a@b.c"), { code: "E_RECIPIENT_NOT_ALLOWED" }))).toBe("E_RECIPIENT_NOT_ALLOWED");
    expect(emailErrorCode(new TypeError("a@b.c"))).toBe("TypeError");
  });
});

describe("agent group", () => {
  it("puts an event in both the team and the agent group", () => {
    const body = JSON.parse(
      buildCaptureBody("phc_test", "stranded-agent", "preview", { event: "agent_turn_completed", distinctId: "u_1", teamId: "org_1", agentName: "triage" }, TS),
    );
    expect(body.properties.$groups).toEqual({ team: "org_1", agent: "org_1:triage" });
    expect(body.properties.agent).toBe("triage");
  });
});

describe("environment separation", () => {
  // Both environments report into one PostHog project, so this property is
  // the only thing keeping preview traffic out of production numbers.
  it("stamps the environment on every event", () => {
    const body = JSON.parse(
      buildCaptureBody("phc_test", "stranded-agent", "preview", { event: "agent_turn_completed", distinctId: "u_1" }, TS),
    );
    expect(body.properties.environment).toBe("preview");
  });

  it("cannot be overwritten by a caller-supplied property", () => {
    const body = JSON.parse(
      buildCaptureBody(
        "phc_test",
        "stranded-agent",
        "preview",
        { event: "agent_turn_completed", distinctId: "u_1", properties: { environment: "production" } },
        TS,
      ),
    );
    expect(body.properties.environment).toBe("preview");
  });

  it("falls back to unknown, never to production, when the var is unset", () => {
    // An unlabelled deploy showing up as production is how preview data
    // quietly becomes production data.
    expect(environmentOf({})).toBe(UNKNOWN_ENVIRONMENT);
    expect(environmentOf({ ENVIRONMENT: "" })).toBe(UNKNOWN_ENVIRONMENT);
    expect(environmentOf({ ENVIRONMENT: "preview" })).toBe("preview");
  });
});

describe("analyticsEnabled", () => {
  it("is off with no key, so a checkout with no PostHog stays silent", () => {
    expect(analyticsEnabled({})).toBe(false);
    expect(analyticsEnabled({ POSTHOG_API_KEY: "" })).toBe(false);
  });

  it("is on once a key is set", () => {
    expect(analyticsEnabled({ POSTHOG_API_KEY: "phc_test" })).toBe(true);
  });
});
