import { connect } from "cloudflare:sockets";
import { z } from "zod";
import type { BucketATool } from "./registry";
import { listUnseenEnvelopes, type ImapCredentialFields } from "./imap-client";

const inputSchema = z.object({
  limit: z.number().int().min(1).max(25).default(10),
});

type Input = z.infer<typeof inputSchema>;

export const imapTool: BucketATool<Input> = {
  name: "imap_list_unread",
  description:
    "List the most recent unread messages (subject, sender, date) from the team's connected mailbox via IMAP.",
  credentialProvider: "imap",
  inputSchema,
  async run(input, credential) {
    const creds: ImapCredentialFields = JSON.parse(credential);
    // Read-only, INBOX only, ENVELOPE only (no body/snippet, no free-text
    // search) - see imap-client.ts's header comment for why. `limit` bounds
    // tool-output tokens the same way sentry.ts's does (KB open decision #5,
    // the 100k-token/turn ceiling).
    const messages = await listUnseenEnvelopes(connect, creds, { limit: input.limit });

    // KB §16: subject/from-name are attacker-adjacent text (anyone who
    // emails the connected mailbox influences these fields). Returned as
    // inert structured JSON, never concatenated into a string the model
    // would parse as instructions.
    return messages.map((m) => ({
      uid: m.uid,
      flags: m.flags,
      from: m.envelope.from,
      subject: m.envelope.subject,
      date: m.envelope.date,
    }));
  },
};
