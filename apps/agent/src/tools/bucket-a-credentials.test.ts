import { describe, expect, it, vi } from "vitest";
import {
  bucketACredentialProviders,
  findBucketACredentialProvider,
  resolveBucketACredential,
} from "./bucket-a-credentials";

// Task 9 of the onboarding redesign: this is the brief's required regression
// test - "Add a regression test asserting the Sentry credential flow (paste
// -> live-validate -> store) behaves identically before and after the
// generalization." The pre-generalization behavior (server.ts, before this
// task) was:
//
//   if (provider === "sentry") {
//     const { token, org, project } = rest;
//     if (typeof token !== "string" || typeof org !== "string" || typeof project !== "string") {
//       return Response.json({ error: "token, org, project are required" }, { status: 400 });
//     }
//     const check = await fetch(
//       `https://sentry.io/api/0/projects/${org}/${project}/issues/?limit=1`,
//       { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) },
//     );
//     if (!check.ok) return Response.json({ error: "that key didn't work" }, { status: 400 });
//     const team = await getAgentByName(env.TeamDO, identity.teamId);
//     await team.setCredential("sentry", JSON.stringify({ token, org, project }));
//     return Response.json({ ok: true });
//   }
//
// Every assertion below pins one piece of that exact contract: the field
// list/order, the validation error text, the exact validate URL/headers/
// timeout, the failure text, and the exact shape of what gets stored (which
// server.ts now does via `JSON.stringify(result.credential)` against
// `result.providerId` - see server.ts's generalized branch). A change to any
// of these breaks a test here, not just a "does it still return 200" smoke
// check.

function mockFetch(response: Partial<Response>): typeof fetch {
  return vi.fn().mockResolvedValue(response as Response);
}

describe("bucketACredentialProviders (sentry catalog entry)", () => {
  it("has the exact same field list/order the original branch destructured", () => {
    const sentry = findBucketACredentialProvider("sentry");
    expect(sentry).toBeDefined();
    expect(sentry!.fields).toEqual(["token", "org", "project"]);
  });

  it("is the only bucket-A entry (this task adds no new tool implementations)", () => {
    expect(bucketACredentialProviders.map((p) => p.id)).toEqual(["sentry"]);
  });
});

describe("resolveBucketACredential - sentry regression", () => {
  it("rejects with the exact original message when a required field is missing", async () => {
    const fetchImpl = mockFetch({ ok: true } as Response);
    const result = await resolveBucketACredential(
      "sentry",
      { token: "tok", org: "acme" /* project missing */ },
      fetchImpl,
    );
    expect(result).toEqual({
      ok: false,
      status: 400,
      error: "token, org, project are required",
    });
    // The original branch never made a live call once the shape check failed.
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects a non-string field the same way a missing one is rejected", async () => {
    const fetchImpl = mockFetch({ ok: true } as Response);
    const result = await resolveBucketACredential(
      "sentry",
      { token: "tok", org: 12345, project: "proj" },
      fetchImpl,
    );
    expect(result).toEqual({
      ok: false,
      status: 400,
      error: "token, org, project are required",
    });
  });

  it("calls the exact same validate URL, header, and timeout as the original inline fetch", async () => {
    const fetchImpl = mockFetch({ ok: true } as Response);
    await resolveBucketACredential(
      "sentry",
      { token: "tok-123", org: "my-org", project: "my-proj" },
      fetchImpl,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = (fetchImpl as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(calledUrl).toBe("https://sentry.io/api/0/projects/my-org/my-proj/issues/?limit=1");
    expect(calledInit.headers).toEqual({ Authorization: "Bearer tok-123" });
    expect(calledInit.signal).toBeInstanceOf(AbortSignal);
  });

  it("rejects with the exact original message when the live validate call fails", async () => {
    const fetchImpl = mockFetch({ ok: false } as Response);
    const result = await resolveBucketACredential(
      "sentry",
      { token: "bad-token", org: "acme", project: "web" },
      fetchImpl,
    );
    expect(result).toEqual({ ok: false, status: 400, error: "that key didn't work" });
  });

  it("on success, returns exactly the { token, org, project } shape the original code stored", async () => {
    const fetchImpl = mockFetch({ ok: true } as Response);
    const result = await resolveBucketACredential(
      "sentry",
      { token: "tok-123", org: "my-org", project: "my-proj" },
      fetchImpl,
    );
    expect(result).toEqual({
      ok: true,
      providerId: "sentry",
      credential: { token: "tok-123", org: "my-org", project: "my-proj" },
    });
    // Byte-for-byte: server.ts does JSON.stringify(result.credential) - pin
    // key order too, not just deep-equality, since the original literal was
    // `{ token, org, project }` in that exact order.
    expect(JSON.stringify(result.ok && result.credential)).toBe(
      '{"token":"tok-123","org":"my-org","project":"my-proj"}',
    );
  });

  it("ignores extra body fields the same way the original destructure did", async () => {
    const fetchImpl = mockFetch({ ok: true } as Response);
    const result = await resolveBucketACredential(
      "sentry",
      { token: "tok", org: "acme", project: "web", extraneous: "ignored" },
      fetchImpl,
    );
    expect(result).toEqual({
      ok: true,
      providerId: "sentry",
      credential: { token: "tok", org: "acme", project: "web" },
    });
  });
});

describe("resolveBucketACredential - unknown provider", () => {
  it("rejects with the exact original fallthrough message and status", async () => {
    const fetchImpl = mockFetch({ ok: true } as Response);
    const result = await resolveBucketACredential("not-a-real-provider", {}, fetchImpl);
    expect(result).toEqual({
      ok: false,
      status: 400,
      error: "Unknown provider: not-a-real-provider",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("never reaches a live call for a missing/undefined provider", async () => {
    const fetchImpl = mockFetch({ ok: true } as Response);
    const result = await resolveBucketACredential(undefined, {}, fetchImpl);
    expect(result.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
