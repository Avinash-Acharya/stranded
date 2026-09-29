import { tool, type ToolSet } from "ai";
import { z } from "zod";

/**
 * A CAP ON WHAT ONE MCP TOOL CALL MAY PUT IN FRONT OF THE MODEL (29 Sep 2026).
 *
 * Our own tools each truncate their output (run_code, the browser, IMAP,
 * search_history). A connected MCP server's did not: whatever a vendor
 * returned went into the turn whole, and Think only trims OLDER messages at
 * read time, so one `list_everything` could spend the builder's whole
 * `turn_token_budget` on a single step, or push compaction mid-turn.
 *
 * Measured on the serialized result, because that is what the model is sent -
 * text parts, `structuredContent` and embedded resources all count. Over the
 * cap, the result becomes one text part: the text the server returned (or,
 * when it returned none, the JSON), cut, with a notice the model can act on.
 * `structuredContent` is dropped rather than cut, since half a JSON object is
 * not one. Images are dropped with it; a vision-sized image is the likeliest
 * reason a result is this big in the first place.
 */

/** ~10k tokens. Large enough for a real page of records, small enough that a
 *  turn survives several of them. */
export const MCP_RESULT_MAX_CHARS = 40_000;

interface McpContentPart {
  type: string;
  text?: string;
}

export interface McpToolResult {
  content?: McpContentPart[];
  structuredContent?: unknown;
  isError?: boolean;
  [key: string]: unknown;
}

/**
 * THE RESULT HANDLE (29 Sep 2026) - the part of an "artifact store" worth
 * having today. A cut result used to lose its tail for good; now the whole
 * text is kept for the rest of the turn under an id, and `read_tool_result`
 * pages through it. Per instance, in memory, cleared when a new turn starts:
 * a handle is for finishing THIS task, never a store a later turn - or
 * another customer - can read. Files passed between connections (a browser
 * download handed to a sandbox) are the other half, and wait until two
 * connections actually need to exchange one.
 */
export class ToolResultStore {
  private readonly results = new Map<string, string>();
  private next = 1;

  /** Keeps the last `MAX_KEPT` results, `MAX_KEPT_CHARS` of each. */
  put(text: string): string {
    const id = `r${this.next++}`;
    this.results.set(id, text.slice(0, MAX_KEPT_CHARS));
    while (this.results.size > MAX_KEPT) this.results.delete(this.results.keys().next().value as string);
    return id;
  }

  read(id: string, offset: number, maxChars = MCP_RESULT_MAX_CHARS) {
    const text = this.results.get(id);
    if (text === undefined) return { error: `No result "${id}" in this turn. Call the tool again.` };
    const start = Math.max(0, Math.floor(offset));
    const chunk = text.slice(start, start + maxChars);
    const end = start + chunk.length;
    return { text: chunk, offset: start, total: text.length, ...(end < text.length ? { nextOffset: end } : {}) };
  }

  clear(): void {
    this.results.clear();
  }
}

const MAX_KEPT = 5;
const MAX_KEPT_CHARS = 2_000_000;

export function readToolResultTool(store: ToolResultStore): ToolSet {
  return {
    read_tool_result: tool({
      description:
        "Read more of a tool result that was cut off. Use the id and offset given in the " +
        "truncation notice. Only works for results from this turn.",
      inputSchema: z.object({
        id: z.string().describe("The result id from the truncation notice, e.g. r1."),
        offset: z.number().int().min(0).describe("Character offset to read from."),
      }),
      execute: async ({ id, offset }) => store.read(id, offset),
    }),
  };
}

// Room for the longest notice, so the cut point is known before the notice.
const NOTICE_RESERVE = 400;

export function capMcpResult<T extends McpToolResult>(
  result: T,
  maxChars = MCP_RESULT_MAX_CHARS,
  store?: ToolResultStore,
): T {
  let size: number;
  try {
    size = JSON.stringify(result).length;
  } catch {
    return result;
  }
  if (size <= maxChars) return result;
  const texts = (result.content ?? [])
    .filter((part) => part.type === "text" && typeof part.text === "string")
    .map((part) => part.text as string);
  const body = texts.length > 0 ? texts.join("\n") : JSON.stringify(result.structuredContent ?? result.content ?? null);
  const kept = body.slice(0, Math.max(0, maxChars - NOTICE_RESERVE));
  const id = store?.put(body);
  const more = id
    ? `Call read_tool_result with id "${id}" and offset ${kept.length} for the rest, or call the tool again with a narrower query.`
    : "If you need more, call the tool again with a narrower query, a filter, or a smaller page size.";
  const notice =
    `\n\n[Truncated by Stranded: this tool returned ${size.toLocaleString("en-US")} characters and only the first ` +
    `${kept.length.toLocaleString("en-US")} are shown. ${more}]`;
  const { structuredContent: _dropped, ...rest } = result;
  return { ...rest, content: [{ type: "text", text: kept + notice }] } as T;
}
