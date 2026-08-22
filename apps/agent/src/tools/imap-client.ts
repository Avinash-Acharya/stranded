// The IMAP wire client behind the "imap" bucket-A credential/tool
// (bucket-a-credentials.ts, imap.ts). Deliberately literal-free: IMAP's
// `{n}\r\n<n raw bytes>` literal-continuation syntax is the main source of
// parsing risk in a hand-rolled client, and this module never needs it -
// LOGIN sends its args as quoted strings (escaped, never a literal), and the
// only FETCH data item requested is ENVELOPE, which in practice always comes
// back as quoted strings/atoms/NIL, never a literal (unlike BODY[...], which
// always does). If a server ever *does* send a literal where this module
// expects a quoted string/atom, `parseImapList` throws a clear, named error
// instead of silently mis-parsing or hanging - see its comment below.
//
// Kept dependency-free of "cloudflare:sockets" on purpose: this repo's test
// suite runs under plain vitest (no @cloudflare/vitest-pool-workers), which
// can't resolve that module. `ImapSocket`/`ImapConnect` below are structural
// types the real `Socket`/`connect` already satisfy - only server.ts and
// imap.ts (real Workers-runtime code) ever import the real module. Same
// "extract the pure logic, inject the runtime bit" idiom
// bucket-a-credentials.ts already uses for `fetchImpl`.

export interface ImapSocket {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  closed: Promise<void>;
  close(): Promise<void>;
}

export type ImapConnect = (
  address: { hostname: string; port: number },
  // `allowHalfOpen` is required (not optional) to structurally match the
  // real `SocketOptions` from "cloudflare:sockets", which requires it too -
  // this module always passes it explicitly (see connectAndLogin below).
  options?: { secureTransport?: string; allowHalfOpen: boolean },
) => ImapSocket;

export interface ImapCredentialFields {
  host: string;
  port: number;
  email: string;
  appPassword: string;
}

export interface ImapAddress {
  name: string | null;
  mailbox: string | null;
  host: string | null;
}

export interface ImapEnvelope {
  date: string | null;
  subject: string | null;
  from: ImapAddress[] | null;
  sender: ImapAddress[] | null;
  replyTo: ImapAddress[] | null;
  to: ImapAddress[] | null;
  cc: ImapAddress[] | null;
  bcc: ImapAddress[] | null;
  inReplyTo: string | null;
  messageId: string | null;
}

export interface ImapMessage {
  seq: number;
  uid: number;
  flags: string[];
  envelope: ImapEnvelope;
}

const DEFAULT_TIMEOUT_MS = 10000;

// --- Pure parsing (string in, value out - no I/O) -------------------------

// IMAP quoted string: wraps in "...", escaping backslash and double-quote.
// Used for LOGIN's email/password args and a SELECTed mailbox name, so none
// of those ever need to be sent as a literal.
export function quoteImapString(s: string): string {
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

// "* SEARCH 3 7 12" -> [3, 7, 12]; "* SEARCH" (no matches) -> [].
export function parseSearchResponse(line: string): number[] {
  const rest = line.replace(/^\*\s*SEARCH\s*/i, "").trim();
  if (!rest) return [];
  return rest.split(/\s+/).map(Number);
}

// A parenthesized IMAP list is a plist of atoms / "quoted strings" / NIL /
// nested (...) lists - the shape FETCH responses and ENVELOPE values both
// use. Represented as a plain tree so the same tokenizer serves both
// `parseFetchLine` (flat key-value pairs like UID/FLAGS/ENVELOPE) and
// `parseEnvelope` (ENVELOPE's own fixed positional structure, RFC 3501
// §7.4.2) without duplicating parsing logic.
export type ImapToken = string | null | ImapToken[];

// Parses one balanced "(...)" list starting at `s[0]`. Throws if it hits a
// `{n}` literal marker - see this module's header comment for why that's an
// intentional V1 scope cut, not a bug.
export function parseImapList(s: string): ImapToken[] {
  const trimmed = s.trim();
  if (trimmed[0] !== "(") {
    throw new Error("imap-client: expected a parenthesized list");
  }
  const { list } = parseListAt(trimmed, 0);
  return list;
}

function parseListAt(s: string, start: number): { list: ImapToken[]; next: number } {
  let i = start + 1; // skip '('
  const list: ImapToken[] = [];
  while (true) {
    while (s[i] === " ") i++;
    if (i >= s.length) {
      throw new Error("imap-client: unterminated list");
    }
    if (s[i] === ")") {
      i++;
      break;
    }
    if (s[i] === "(") {
      const sub = parseListAt(s, i);
      list.push(sub.list);
      i = sub.next;
    } else if (s[i] === '"') {
      const q = parseQuotedAt(s, i);
      list.push(q.value);
      i = q.next;
    } else if (s[i] === "{") {
      throw new Error("imap-client: literal response not supported (V1 scope cut)");
    } else {
      const a = parseAtomAt(s, i);
      list.push(a.value.toUpperCase() === "NIL" ? null : a.value);
      i = a.next;
    }
  }
  return { list, next: i };
}

function parseQuotedAt(s: string, start: number): { value: string; next: number } {
  let i = start + 1; // skip opening quote
  let out = "";
  while (s[i] !== '"') {
    if (i >= s.length) throw new Error("imap-client: unterminated quoted string");
    if (s[i] === "\\") {
      out += s[i + 1];
      i += 2;
    } else {
      out += s[i];
      i++;
    }
  }
  return { value: out, next: i + 1 };
}

function parseAtomAt(s: string, start: number): { value: string; next: number } {
  let i = start;
  while (i < s.length && !" ()\"".includes(s[i])) i++;
  return { value: s.slice(start, i), next: i };
}

function toAddressList(token: ImapToken | undefined): ImapAddress[] | null {
  if (token === undefined || token === null) return null;
  if (!Array.isArray(token)) return null;
  return token
    .filter((entry): entry is ImapToken[] => Array.isArray(entry))
    .map(([name, , mailbox, host]) => ({
      name: typeof name === "string" ? name : null,
      mailbox: typeof mailbox === "string" ? mailbox : null,
      host: typeof host === "string" ? host : null,
    }));
}

// Interprets an already-tokenized ENVELOPE value (RFC 3501 §7.4.2's fixed
// 10-field structure) - callers get the tokens via `parseImapList` on the
// isolated ENVELOPE substring a FETCH response line hands them.
export function parseEnvelope(tokens: ImapToken[]): ImapEnvelope {
  const [date, subject, from, sender, replyTo, to, cc, bcc, inReplyTo, messageId] = tokens;
  return {
    date: typeof date === "string" ? date : null,
    subject: typeof subject === "string" ? subject : null,
    from: toAddressList(from),
    sender: toAddressList(sender),
    replyTo: toAddressList(replyTo),
    to: toAddressList(to),
    cc: toAddressList(cc),
    bcc: toAddressList(bcc),
    inReplyTo: typeof inReplyTo === "string" ? inReplyTo : null,
    messageId: typeof messageId === "string" ? messageId : null,
  };
}

function parseFetchLine(line: string): ImapMessage | null {
  const match = /^\*\s*(\d+)\s+FETCH\s+(\(.*\))\s*$/i.exec(line);
  if (!match) return null;
  const seq = Number(match[1]);
  const tokens = parseImapList(match[2]);
  let uid: number | null = null;
  let flags: string[] = [];
  let envelope: ImapEnvelope | null = null;
  for (let i = 0; i + 1 < tokens.length; i += 2) {
    const key = tokens[i];
    const value = tokens[i + 1];
    if (typeof key !== "string") continue;
    switch (key.toUpperCase()) {
      case "UID":
        if (typeof value === "string") uid = Number(value);
        break;
      case "FLAGS":
        if (Array.isArray(value)) {
          flags = value.filter((v): v is string => typeof v === "string");
        }
        break;
      case "ENVELOPE":
        if (Array.isArray(value)) envelope = parseEnvelope(value);
        break;
    }
  }
  if (uid === null || envelope === null) return null;
  return { seq, uid, flags, envelope };
}

// --- Stream plumbing (needs a real or fake ImapSocket) ---------------------

// Buffers bytes across chunk boundaries and yields \r\n-terminated lines -
// the part most likely to have a real bug (a line split across two `read()`
// calls), so it gets its own direct test.
export function createLineReader(readable: ReadableStream<Uint8Array>): {
  readLine(): Promise<string | null>;
} {
  const reader = readable.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  return {
    async readLine(): Promise<string | null> {
      while (true) {
        const idx = buffer.indexOf("\r\n");
        if (idx !== -1) {
          const line = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          return line;
        }
        const { value, done } = await reader.read();
        if (done) return null;
        buffer += decoder.decode(value, { stream: true });
      }
    },
  };
}

type LineReader = ReturnType<typeof createLineReader>;

// Sockets have no built-in timeout/AbortSignal (unlike `fetch`'s
// `AbortSignal.timeout` sentry.ts uses) - this is the manual equivalent,
// closing the socket on expiry so a hung read doesn't leak a connection.
function withTimeout<T>(promise: Promise<T>, ms: number, socket: ImapSocket): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.close().catch(() => {});
      reject(new Error("imap-client: timed out"));
    }, ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

async function readTaggedResponse(
  reader: LineReader,
  tag: string,
): Promise<{ untagged: string[]; tagged: string }> {
  const untagged: string[] = [];
  while (true) {
    const line = await reader.readLine();
    if (line === null) {
      throw new Error("imap-client: connection closed unexpectedly");
    }
    if (line.startsWith(`${tag} `)) {
      return { untagged, tagged: line };
    }
    untagged.push(line);
  }
}

interface ImapSession {
  socket: ImapSocket;
  reader: LineReader;
  writer: WritableStreamDefaultWriter<Uint8Array>;
  nextTag(): string;
}

const encoder = new TextEncoder();

async function writeCommand(writer: WritableStreamDefaultWriter<Uint8Array>, line: string) {
  await writer.write(encoder.encode(`${line}\r\n`));
}

// Connect -> read greeting -> LOGIN. Shared by both entry points below.
// Never puts `creds.appPassword` into a thrown error - only "IMAP login
// failed" or the server's own tagged NO/BAD text.
async function connectAndLogin(
  connect: ImapConnect,
  creds: ImapCredentialFields,
  timeoutMs: number,
): Promise<ImapSession> {
  const socket = connect(
    { hostname: creds.host, port: creds.port },
    { secureTransport: "on", allowHalfOpen: false },
  );
  const reader = createLineReader(socket.readable);
  const writer = socket.writable.getWriter();
  let tagCounter = 0;
  const nextTag = () => `a${++tagCounter}`;

  const greeting = await withTimeout(reader.readLine(), timeoutMs, socket);
  if (greeting === null) {
    throw new Error("imap-client: connection closed before greeting");
  }

  const tag = nextTag();
  await writeCommand(writer, `${tag} LOGIN ${quoteImapString(creds.email)} ${quoteImapString(creds.appPassword)}`);
  const { tagged } = await withTimeout(readTaggedResponse(reader, tag), timeoutMs, socket);
  if (!tagged.startsWith(`${tag} OK`)) {
    await socket.close().catch(() => {});
    throw new Error("IMAP login failed");
  }
  return { socket, reader, writer, nextTag };
}

async function bestEffortLogout(session: ImapSession, timeoutMs: number) {
  try {
    const tag = session.nextTag();
    await writeCommand(session.writer, `${tag} LOGOUT`);
    await withTimeout(readTaggedResponse(session.reader, tag), timeoutMs, session.socket);
  } catch {
    // Best-effort only - the caller already has what it needs.
  } finally {
    await session.socket.close().catch(() => {});
  }
}

// --- Session API (what callers actually use) --------------------------------

// Connect -> LOGIN -> LOGOUT -> close, all within this one call (never holds
// the socket open beyond it - KB §8.2b/§15). A successful LOGIN alone proves
// the credential works; no SELECT needed, mirroring Sentry's "one cheap
// call" validation (bucket-a-credentials.ts).
export async function verifyImapLogin(
  connect: ImapConnect,
  creds: ImapCredentialFields,
  opts?: { timeoutMs?: number },
): Promise<boolean> {
  const timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let session: ImapSession;
  try {
    session = await connectAndLogin(connect, creds, timeoutMs);
  } catch {
    return false;
  }
  await bestEffortLogout(session, timeoutMs);
  return true;
}

// Connect -> LOGIN -> SELECT mailbox -> SEARCH UNSEEN -> FETCH (UID FLAGS
// ENVELOPE) for the most recent `limit` results -> LOGOUT -> close, all
// within this one call. SEARCH results are ascending by mailbox position, so
// "most recent N" is the *tail* of that array, not the head. FETCH addresses
// a comma-joined sequence set, not a range, since unread messages aren't
// contiguous.
export async function listUnseenEnvelopes(
  connect: ImapConnect,
  creds: ImapCredentialFields,
  opts: { mailbox?: string; limit: number; timeoutMs?: number },
): Promise<ImapMessage[]> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const mailbox = opts.mailbox ?? "INBOX";
  const session = await connectAndLogin(connect, creds, timeoutMs);
  const { socket, reader, writer, nextTag } = session;
  try {
    let tag = nextTag();
    await writeCommand(writer, `${tag} SELECT ${quoteImapString(mailbox)}`);
    const selectResp = await withTimeout(readTaggedResponse(reader, tag), timeoutMs, socket);
    if (!selectResp.tagged.startsWith(`${tag} OK`)) {
      throw new Error(`IMAP SELECT failed for mailbox "${mailbox}"`);
    }

    tag = nextTag();
    await writeCommand(writer, `${tag} SEARCH UNSEEN`);
    const searchResp = await withTimeout(readTaggedResponse(reader, tag), timeoutMs, socket);
    if (!searchResp.tagged.startsWith(`${tag} OK`)) {
      throw new Error("IMAP SEARCH failed");
    }
    const searchLine = searchResp.untagged.find((l) => /^\*\s*SEARCH/i.test(l));
    const allSeqs = searchLine ? parseSearchResponse(searchLine) : [];
    const seqs = allSeqs.slice(-opts.limit);
    if (seqs.length === 0) return [];

    tag = nextTag();
    await writeCommand(writer, `${tag} FETCH ${seqs.join(",")} (UID FLAGS ENVELOPE)`);
    const fetchResp = await withTimeout(readTaggedResponse(reader, tag), timeoutMs, socket);
    if (!fetchResp.tagged.startsWith(`${tag} OK`)) {
      throw new Error("IMAP FETCH failed");
    }
    const messages: ImapMessage[] = [];
    for (const line of fetchResp.untagged) {
      const parsed = parseFetchLine(line);
      if (parsed) messages.push(parsed);
    }
    return messages;
  } finally {
    await bestEffortLogout(session, timeoutMs);
  }
}
