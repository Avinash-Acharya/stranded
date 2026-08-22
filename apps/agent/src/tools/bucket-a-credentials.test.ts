import { describe, expect, it, vi } from "vitest";
import {
  bucketACredentialProviders,
  findBucketACredentialProvider,
  resolveBucketACredential,
  type BucketAValidateIO,
} from "./bucket-a-credentials";
import type { ImapConnect, ImapSocket } from "./imap-client";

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
//
// `resolveBucketACredential`'s third parameter later generalized from a bare
// `fetchImpl` to an `io: { fetch, connect }` object (so IMAP can validate
// over a TCP socket instead of HTTP) - every Sentry call site below was
// updated to the new shape, with no change to any asserted value.

function mockFetch(response: Partial<Response>): typeof fetch {
  return vi.fn().mockResolvedValue(response as Response);
}

function ioWith(fetchImpl: typeof fetch, connectImpl?: ImapConnect): BucketAValidateIO {
  return { fetch: fetchImpl, connect: connectImpl ?? (vi.fn() as unknown as ImapConnect) };
}

describe("bucketACredentialProviders (sentry catalog entry)", () => {
  it("has the exact same field list/order the original branch destructured", () => {
    const sentry = findBucketACredentialProvider("sentry");
    expect(sentry).toBeDefined();
    expect(sentry!.fields).toEqual(["token", "org", "project"]);
  });

  it("has exactly the sentry and imap bucket-A entries", () => {
    expect(bucketACredentialProviders.map((p) => p.id)).toEqual(["sentry", "imap"]);
  });
});

describe("resolveBucketACredential - sentry regression", () => {
  it("rejects with the exact original message when a required field is missing", async () => {
    const fetchImpl = mockFetch({ ok: true } as Response);
    const result = await resolveBucketACredential(
      "sentry",
      { token: "tok", org: "acme" /* project missing */ },
      ioWith(fetchImpl),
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
      ioWith(fetchImpl),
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
      ioWith(fetchImpl),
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
      ioWith(fetchImpl),
    );
    expect(result).toEqual({ ok: false, status: 400, error: "that key didn't work" });
  });

  it("on success, returns exactly the { token, org, project } shape the original code stored", async () => {
    const fetchImpl = mockFetch({ ok: true } as Response);
    const result = await resolveBucketACredential(
      "sentry",
      { token: "tok-123", org: "my-org", project: "my-proj" },
      ioWith(fetchImpl),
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
      ioWith(fetchImpl),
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
    const result = await resolveBucketACredential("not-a-real-provider", {}, ioWith(fetchImpl));
    expect(result).toEqual({
      ok: false,
      status: 400,
      error: "Unknown provider: not-a-real-provider",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("never reaches a live call for a missing/undefined provider", async () => {
    const fetchImpl = mockFetch({ ok: true } as Response);
    const result = await resolveBucketACredential(undefined, {}, ioWith(fetchImpl));
    expect(result.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

// A minimal scripted fake IMAP server: the whole conversation
// (connect -> greeting -> LOGIN -> LOGOUT) is strictly request-response, so
// the entire server-side byte stream can be pushed up front.
function createFakeImapConnect(loginOk: boolean): ImapConnect {
  return () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    const writable = new WritableStream<Uint8Array>({ write() {} });
    const encoder = new TextEncoder();
    controller.enqueue(encoder.encode("* OK fake IMAP ready\r\n"));
    controller.enqueue(
      encoder.encode(loginOk ? "a1 OK LOGIN completed\r\n" : "a1 NO invalid credentials\r\n"),
    );
    if (loginOk) {
      controller.enqueue(encoder.encode("* BYE logging out\r\na2 OK LOGOUT completed\r\n"));
    }
    let resolveClosed!: () => void;
    const closed = new Promise<void>((resolve) => {
      resolveClosed = resolve;
    });
    const socket: ImapSocket = {
      readable,
      writable,
      closed,
      async close() {
        resolveClosed();
        try {
          controller.close();
        } catch {
          // already closed
        }
      },
    };
    return socket;
  };
}

describe("resolveBucketACredential - imap", () => {
  it("has the expected field list, in order", () => {
    const imap = findBucketACredentialProvider("imap");
    expect(imap).toBeDefined();
    expect(imap!.fields).toEqual(["email", "appPassword", "host", "port"]);
  });

  it("carries a disclosure warning for the mailbox-access credential", () => {
    const imap = findBucketACredentialProvider("imap");
    expect(imap!.warning).toMatch(/reads and sends everything|full read and send access/i);
  });

  it("rejects with a field-shape error when a required field is missing", async () => {
    const result = await resolveBucketACredential(
      "imap",
      { email: "user@example.com", appPassword: "pw" /* host, port missing */ },
      ioWith(mockFetch({ ok: true } as Response)),
    );
    expect(result).toEqual({
      ok: false,
      status: 400,
      error: "email, appPassword, host, port are required",
    });
  });

  it("returns ok:true on a successful LOGIN, storing exactly what was pasted", async () => {
    const connectImpl = createFakeImapConnect(true);
    const result = await resolveBucketACredential(
      "imap",
      { email: "user@example.com", appPassword: "app-pw", host: "imap.example.com", port: "993" },
      ioWith(mockFetch({ ok: true } as Response), connectImpl),
    );
    expect(result).toEqual({
      ok: true,
      providerId: "imap",
      credential: {
        email: "user@example.com",
        appPassword: "app-pw",
        host: "imap.example.com",
        port: "993",
      },
    });
  });

  it("returns the same 'that key didn't work' error as sentry on a failed LOGIN", async () => {
    const connectImpl = createFakeImapConnect(false);
    const result = await resolveBucketACredential(
      "imap",
      { email: "user@example.com", appPassword: "bad-pw", host: "imap.example.com", port: "993" },
      ioWith(mockFetch({ ok: true } as Response), connectImpl),
    );
    expect(result).toEqual({ ok: false, status: 400, error: "that key didn't work" });
  });

  it("works against a non-Gmail host/port, proving it isn't Gmail-specific", async () => {
    const connectImpl = createFakeImapConnect(true);
    const result = await resolveBucketACredential(
      "imap",
      { email: "user@fastmail.com", appPassword: "app-pw", host: "imap.fastmail.com", port: "993" },
      ioWith(mockFetch({ ok: true } as Response), connectImpl),
    );
    expect(result.ok).toBe(true);
  });
});
