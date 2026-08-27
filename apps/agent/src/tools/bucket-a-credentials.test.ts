import { describe, expect, it, vi } from "vitest";
import {
  bucketACredentialProviders,
  findBucketACredentialProvider,
  resolveBucketACredential,
  type BucketAValidateIO,
} from "./bucket-a-credentials";
import type { ImapConnect, ImapSocket } from "./imap-client";

function mockFetch(response: Partial<Response>): typeof fetch {
  return vi.fn().mockResolvedValue(response as Response);
}

function ioWith(fetchImpl: typeof fetch, connectImpl?: ImapConnect): BucketAValidateIO {
  return { fetch: fetchImpl, connect: connectImpl ?? (vi.fn() as unknown as ImapConnect) };
}

describe("bucketACredentialProviders (catalog)", () => {
  it("has exactly the imap bucket-A entry - Sentry moved to its own remote MCP server", () => {
    expect(bucketACredentialProviders.map((p) => p.id)).toEqual(["imap"]);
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

  it("returns 'that key didn't work' on a failed LOGIN", async () => {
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
