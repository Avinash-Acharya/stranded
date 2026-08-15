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
        const credential = await team.getCredential(t.credentialProvider);
        if (!credential) {
          throw new Error(
            `No ${t.credentialProvider} credential connected for this team.`,
          );
        }
        return t.run(input, credential);
      },
    });
  }
  return toolSet;
}
