import { tool, type ToolSet } from "ai";
import type { ZodType } from "zod";
import type { TeamDO } from "../team";

// The tool layer behind our own interface (KB §8, sprint block 3). Vendor
// HTTP/schema logic lives entirely inside a tool's `run()` - nothing
// vendor-specific belongs in this file or in server.ts. Adding the next
// bucket-A tool (Linear, Stripe, ...) means writing one more `BucketATool`
// object, not touching this wiring.
export interface BucketATool<TInput> {
  name: string;
  description: string;
  credentialProvider: string;
  inputSchema: ZodType<TInput>;
  run(input: TInput, credential: string): Promise<unknown>;
}

// `team.getCredential` is only ever called from here, server-side, inside a
// tool's `execute`. Its plaintext result is never itself the tool result -
// KB §8.8's "the agent never sees the credential" is about the model, not
// this Worker process.

// KB §14c item 11 ("loop policy"): server.ts's `stopWhen` predicates are only
// evaluated *between* AI SDK steps, so a single hanging tool call sails
// straight past the turn's wall-clock ceiling - the step that contains it
// never completes, so `stopWhen` never even gets a chance to look. This is
// the harness-level backstop: every tool call gets its own hard ceiling
// here, at the one choke point every tool call already passes through,
// independent of whether a given tool's own `run()` remembers to self-police
// (imap-client.ts already does, via `AbortSignal.timeout`/`withTimeout` -
// this doesn't replace that, it covers the tool that forgets to). On timeout this throws, which the AI SDK
// turns into a normal recoverable tool-result error (not a hard crash) -
// the model sees "this tool timed out" and the turn's step completes, so the
// wall-clock `stopWhen` check can finally run. Known remaining limit, same
// one server.ts already writes down: this unblocks the *turn*, it doesn't
// cancel the underlying operation (e.g. a still-open IMAP socket) - true
// cancellation would need an AbortSignal threaded into every `run()`, not
// justified while the DO wall-clock cost of a leaked call is still a
// rounding error (KB §12/open decision #5).
// 3 minutes (owner, 23 Sep 2026; was 60s): vendor reports and exports
// routinely take one to three. server.ts applies the same number to MCP
// tool calls, whose SDK default is also 60s.
export const TOOL_CALL_TIMEOUT_MS = 180_000;

function withCallTimeout<T>(promise: Promise<T>, toolName: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Tool "${toolName}" timed out after ${TOOL_CALL_TIMEOUT_MS}ms`));
    }, TOOL_CALL_TIMEOUT_MS);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export function buildToolSet(
  team: DurableObjectStub<TeamDO>,
  tools: BucketATool<any>[],
): ToolSet {
  const toolSet: ToolSet = {};
  for (const t of tools) {
    toolSet[t.name] = tool({
      description: t.description,
      inputSchema: t.inputSchema,
      execute: async (input) => {
        return withCallTimeout(
          (async () => {
            const credential = await team.getCredential(t.credentialProvider);
            if (!credential) {
              throw new Error(
                `No ${t.credentialProvider} credential connected for this team.`,
              );
            }
            return t.run(input, credential);
          })(),
          t.name,
        );
      },
    });
  }
  return toolSet;
}
