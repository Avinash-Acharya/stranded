import { isAcceptableImagePart, UPLOAD_MAX_PER_MESSAGE } from "./end-user-uploads";

/**
 * WHAT A BROWSER IS ALLOWED TO PUT INTO A TRANSCRIPT (23 Sep 2026).
 *
 * Think persists the `messages` array a chat request carries
 * (`_handleChatRequest` -> `_persistIncomingMessage` in
 * node_modules/@cloudflare/think). It appends any id it has not seen and
 * UPDATES any id it has. So a raw WebSocket client could:
 *
 *   - add `assistant` turns the model never wrote, with fake tool results in
 *     them, to steer the next turn; and
 *   - rewrite the text of real assistant turns already stored.
 *
 * The second one broke a product promise outright: a published demo is
 * "a recording, never typed" (listing-demo.ts re-reads the transcript), and
 * the transcript was typeable.
 *
 * The rule here: the server's copy wins for every id it already holds, and a
 * NEW message is accepted only as a `user` message made of text and file
 * parts. `clientTools` is removed (this product declares none, and a client
 * that declares tools writes tool definitions into the model's context), and
 * `tool-result` frames are dropped for the same reason: with no client tools
 * there is no legitimate result for a browser to supply.
 *
 * A new file part is kept only if it is an image the composer could have
 * made (`isAcceptableImagePart`), and at most `UPLOAD_MAX_PER_MESSAGE` of
 * them (26 Sep 2026).
 */

const CHAT_REQUEST = "cf_agent_use_chat_request";
const TOOL_RESULT = "cf_agent_tool_result";
const USER_PART_TYPES = new Set(["text", "file"]);

interface StoredMessage {
  id: string;
}

/** Returns the frame to hand to Think, or null to drop it. */
export function sanitizeChatFrame(raw: string, serverMessages: readonly StoredMessage[]): string | null {
  let frame: Record<string, unknown>;
  try {
    frame = JSON.parse(raw);
  } catch {
    return raw;
  }
  if (!frame || typeof frame !== "object") return raw;
  if (frame.type === TOOL_RESULT) return null;
  if (frame.type !== CHAT_REQUEST) return raw;

  const init = frame.init as { body?: unknown } | undefined;
  if (!init || typeof init.body !== "string") return raw;
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(init.body);
  } catch {
    return raw;
  }
  if (!Array.isArray(body.messages)) return raw;

  const stored = new Map(serverMessages.map((m) => [m.id, m]));
  const messages: unknown[] = [];
  for (const incoming of body.messages as Array<Record<string, unknown>>) {
    if (!incoming || typeof incoming !== "object") continue;
    const id = typeof incoming.id === "string" ? incoming.id : "";
    const known = stored.get(id);
    if (known) {
      messages.push(known);
      continue;
    }
    if (incoming.role !== "user") continue;
    let files = 0;
    const parts = Array.isArray(incoming.parts)
      ? (incoming.parts as Array<{ type?: unknown; mediaType?: unknown; url?: unknown }>).filter((p) => {
          if (!p || typeof p.type !== "string" || !USER_PART_TYPES.has(p.type)) return false;
          if (p.type !== "file") return true;
          return isAcceptableImagePart(p) && ++files <= UPLOAD_MAX_PER_MESSAGE;
        })
      : [];
    if (parts.length === 0) continue;
    messages.push({ id, role: "user", parts });
  }

  const { clientTools: _dropped, ...rest } = body;
  void _dropped;
  return JSON.stringify({ ...frame, init: { ...init, body: JSON.stringify({ ...rest, messages }) } });
}
