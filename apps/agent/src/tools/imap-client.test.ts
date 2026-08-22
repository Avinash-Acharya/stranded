import { describe, expect, it } from "vitest";
import {
  createLineReader,
  listUnseenEnvelopes,
  parseEnvelope,
  parseImapList,
  parseSearchResponse,
  quoteImapString,
  verifyImapLogin,
  type ImapConnect,
  type ImapSocket,
} from "./imap-client";

// --- pure parsing -----------------------------------------------------------

describe("quoteImapString", () => {
  it("escapes backslash and double-quote", () => {
    expect(quoteImapString('he said "hi" \\ bye')).toBe('"he said \\"hi\\" \\\\ bye"');
  });

  it("round-trips through parseImapList's quoted-string parsing", () => {
    const original = 'a "tricky" \\name';
    const [value] = parseImapList(`(${quoteImapString(original)})`);
    expect(value).toBe(original);
  });
});

describe("parseSearchResponse", () => {
  it("parses a populated SEARCH line", () => {
    expect(parseSearchResponse("* SEARCH 3 7 12")).toEqual([3, 7, 12]);
  });

  it("parses an empty SEARCH line (no matches)", () => {
    expect(parseSearchResponse("* SEARCH")).toEqual([]);
  });
});

describe("parseImapList", () => {
  it("parses atoms, quoted strings, NIL, and nested lists", () => {
    expect(parseImapList('(UID 1023 FLAGS (\\Seen \\Flagged) SUBJ NIL)')).toEqual([
      "UID",
      "1023",
      "FLAGS",
      ["\\Seen", "\\Flagged"],
      "SUBJ",
      null,
    ]);
  });

  it("throws a named error on an IMAP literal marker (V1 scope cut)", () => {
    expect(() => parseImapList("(FOO {3})")).toThrow(/literal response not supported/);
  });
});

describe("parseEnvelope", () => {
  it("maps the fixed 10-field structure, including NIL fields and escaped-quote address names", () => {
    const tokens = parseImapList(
      '("Tue, 1 Jan 2026 10:00:00 +0000" "Hello" ' +
        '(("Alice" NIL "alice" "example.com")("O\\"Brien, J" NIL "obrien" "example.com")) ' +
        "NIL NIL " +
        '(("Bob" NIL "bob" "example.com")) ' +
        "NIL NIL NIL " +
        '"<msg1@example.com>")',
    );
    const envelope = parseEnvelope(tokens);
    expect(envelope).toEqual({
      date: "Tue, 1 Jan 2026 10:00:00 +0000",
      subject: "Hello",
      from: [
        { name: "Alice", mailbox: "alice", host: "example.com" },
        { name: 'O"Brien, J', mailbox: "obrien", host: "example.com" },
      ],
      sender: null,
      replyTo: null,
      to: [{ name: "Bob", mailbox: "bob", host: "example.com" }],
      cc: null,
      bcc: null,
      inReplyTo: null,
      messageId: "<msg1@example.com>",
    });
  });
});

// --- stream plumbing ---------------------------------------------------------

describe("createLineReader", () => {
  it("yields a clean line even when \\r\\n is split across two chunks", async () => {
    const encoder = new TextEncoder();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    const reader = createLineReader(readable);
    controller.enqueue(encoder.encode("* OK Gimap ready\r"));
    controller.enqueue(encoder.encode("\n* second line\r\n"));
    controller.close();

    expect(await reader.readLine()).toBe("* OK Gimap ready");
    expect(await reader.readLine()).toBe("* second line");
    expect(await reader.readLine()).toBeNull();
  });
});

// --- end-to-end against a fake IMAP server ----------------------------------

function createFakeSocket(): { socket: ImapSocket; written: () => string[]; push: (text: string) => void; close: () => void } {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const readable = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  const chunks: string[] = [];
  const decoder = new TextDecoder();
  const writable = new WritableStream<Uint8Array>({
    write(chunk) {
      chunks.push(decoder.decode(chunk));
    },
  });
  let resolveClosed!: () => void;
  const closedPromise = new Promise<void>((resolve) => {
    resolveClosed = resolve;
  });
  const socket: ImapSocket = {
    readable,
    writable,
    closed: closedPromise,
    async close() {
      resolveClosed();
      try {
        controller.close();
      } catch {
        // already closed
      }
    },
  };
  return {
    socket,
    written: () => chunks,
    push: (text: string) => controller.enqueue(new TextEncoder().encode(text)),
    close: () => socket.close(),
  };
}

describe("verifyImapLogin", () => {
  it("returns false when the server responds LOGIN NO", async () => {
    const fake = createFakeSocket();
    fake.push("* OK Gimap ready\r\n");
    fake.push("a1 NO invalid credentials\r\n");
    const connect: ImapConnect = () => fake.socket;

    const result = await verifyImapLogin(connect, {
      host: "imap.example.com",
      port: 993,
      email: "user@example.com",
      appPassword: "bad-password",
    });

    expect(result).toBe(false);
    expect(fake.written()[0]).toContain('LOGIN "user@example.com" "bad-password"');
  });

  it("returns true and sends LOGOUT when the server responds LOGIN OK", async () => {
    const fake = createFakeSocket();
    fake.push("* OK Gimap ready\r\n");
    fake.push("a1 OK LOGIN completed\r\n");
    fake.push("* BYE Logging out\r\na2 OK LOGOUT completed\r\n");
    const connect: ImapConnect = () => fake.socket;

    const result = await verifyImapLogin(connect, {
      host: "imap.example.com",
      port: 993,
      email: "user@example.com",
      appPassword: "good-password",
    });

    expect(result).toBe(true);
    expect(fake.written().some((w) => w.startsWith("a2 LOGOUT"))).toBe(true);
  });
});

describe("listUnseenEnvelopes", () => {
  it("selects, searches, and fetches the most recent `limit` unseen messages", async () => {
    const fake = createFakeSocket();
    fake.push("* OK Gimap ready\r\n");
    fake.push("a1 OK LOGIN completed\r\n");
    fake.push("* 5 EXISTS\r\n* 0 RECENT\r\na2 OK [READ-WRITE] SELECT completed\r\n");
    fake.push("* SEARCH 2 4 5\r\na3 OK SEARCH completed\r\n");
    fake.push(
      '* 4 FETCH (UID 104 FLAGS (\\Seen) ENVELOPE ("Tue, 1 Jan 2026 10:00:00 +0000" "Hello" ' +
        '(("Alice" NIL "alice" "example.com")) NIL NIL (("Bob" NIL "bob" "example.com")) NIL NIL NIL "<msg1@example.com>"))\r\n' +
        "* 5 FETCH (UID 105 FLAGS (\\Seen \\Flagged) ENVELOPE (\"Wed, 2 Jan 2026 11:00:00 +0000\" NIL NIL NIL NIL NIL NIL NIL NIL NIL))\r\n" +
        "a4 OK FETCH completed\r\n",
    );
    fake.push("* BYE Logging out\r\na5 OK LOGOUT completed\r\n");
    const connect: ImapConnect = () => fake.socket;

    const messages = await listUnseenEnvelopes(
      connect,
      { host: "imap.example.com", port: 993, email: "user@example.com", appPassword: "pw" },
      { limit: 2 },
    );

    expect(messages).toHaveLength(2);
    expect(messages[0]).toEqual({
      seq: 4,
      uid: 104,
      flags: ["\\Seen"],
      envelope: expect.objectContaining({ subject: "Hello", messageId: "<msg1@example.com>" }),
    });
    expect(messages[1]).toEqual({
      seq: 5,
      uid: 105,
      flags: ["\\Seen", "\\Flagged"],
      envelope: expect.objectContaining({ subject: null, from: null }),
    });

    // "most recent" = the tail of the ascending SEARCH result (2 was dropped, not 5).
    expect(messages.map((m) => m.seq)).toEqual([4, 5]);
    expect(fake.written().some((w) => w.startsWith("a4 FETCH 4,5"))).toBe(true);
  });
});
