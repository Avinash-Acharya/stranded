import { tool, type ToolSet } from "ai";
import { z } from "zod";

/**
 * A FILE THE AGENT MADE, HANDED TO THE CUSTOMER (30 Sep 2026).
 *
 * Every Think agent has a workspace - a filesystem in its own Durable Object's
 * SQLite - and on a customer's instance that is THEIR copy's storage, nobody
 * else's. The agent could already `write` a report there; nothing could get
 * it out. This tool is the hand-over, and like `request_connection` it only
 * draws a card: it checks the file is there and returns what the chat needs
 * to show a Download button. The bytes leave through the end-user API's
 * `file` route, which reads the caller's own instance and no other.
 *
 * Customer instances only. The builder's chat sends `BUILDER_CHAT_TOOLS`, and
 * a builder who wants to see a file uses the agent as a customer.
 */

/** Past this a file is refused rather than shared. A generous ceiling for
 *  the text formats an agent can make here (md, csv, json, html, txt); the
 *  download is read into memory in one piece. */
export const SHARE_FILE_MAX_BYTES = 10 * 1024 * 1024;

type Stat = { type: string; name: string; size: number; mimeType: string } | null;

export type ShareFileResult =
  | { shared: true; path: string; name: string; size: number; mimeType: string; note?: string }
  | { shared: false; error: string };

/** The check, apart from the tool so it is testable without a workspace. */
export function shareFileResult(path: string, stat: Stat, note?: string): ShareFileResult {
  if (!stat) return { shared: false, error: `There is no file at ${path}. Write it first, then share it.` };
  if (stat.type !== "file") return { shared: false, error: `${path} is a folder, not a file.` };
  if (stat.size > SHARE_FILE_MAX_BYTES) {
    return { shared: false, error: `${path} is over the ${SHARE_FILE_MAX_BYTES / 1024 / 1024} MB limit for a shared file.` };
  }
  return { shared: true, path, name: stat.name, size: stat.size, mimeType: stat.mimeType, ...(note ? { note } : {}) };
}

export function shareFileTool(stat: (path: string) => Promise<Stat>): ToolSet {
  return {
    share_file: tool({
      description:
        "Give the customer a file you made, as a Download button in this chat. Write the file " +
        "into your workspace first (the `write` tool), then call this with its path. Use it " +
        "whenever they ask for something to keep - a report, a CSV, a draft, a list. Text " +
        "formats only: .md, .csv, .json, .html, .txt. Do not paste the whole file into your " +
        "answer as well; one line saying what it is is enough.",
      inputSchema: z.object({
        path: z.string().describe("The file's path in your workspace, e.g. /reports/march.csv"),
        note: z.string().max(200).optional().describe("One short line shown on the card"),
      }),
      execute: async ({ path, note }) => shareFileResult(path, await stat(path), note),
    }),
  };
}

/**
 * HOW MUCH ONE CUSTOMER'S COPY MAY HOLD (owner, 30 Sep 2026). Every file the
 * agent writes for them sits in their instance's Durable Object storage until
 * they delete it, which they can, from the Files page. At the limit the agent
 * is refused the tools that add bytes and told to send them there.
 */
export const WORKSPACE_MAX_BYTES = 20 * 1024 * 1024;

/** The tools that can grow the workspace. `bash` can write anything, so it is
 *  refused on a full workspace rather than measured. */
const GROWING_TOOLS = new Set(["write", "edit", "bash"]);

/**
 * Why this call must not run, or null. `used` is the workspace's current
 * total; a `write` or an `edit` adds at most the text it carries.
 */
export function workspaceWriteRefusal(toolName: string, input: unknown, used: number): string | null {
  if (!GROWING_TOOLS.has(toolName)) return null;
  const fields = (input ?? {}) as { content?: unknown; new_string?: unknown };
  const text = toolName === "write" ? fields.content : toolName === "edit" ? fields.new_string : "";
  const adding = typeof text === "string" ? new TextEncoder().encode(text).length : 0;
  if (used + adding <= WORKSPACE_MAX_BYTES && used < WORKSPACE_MAX_BYTES) return null;
  const mb = (n: number) => (n / 1024 / 1024).toFixed(1);
  return (
    `The customer's file storage is full (${mb(used)} of ${mb(WORKSPACE_MAX_BYTES)} MB). ` +
    "Nothing was written. Tell them to delete files they no longer need from the Files page " +
    "for this agent, then ask again. Do not retry this call."
  );
}
