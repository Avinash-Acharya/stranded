/**
 * Agent export (pivot doc §10, "Offboarding": *"Agent definitions and knowledge
 * bases are exportable. User data is not. State both plainly."*).
 *
 * WHAT WAS ACTUALLY MISSING. `archiveToR2` existed, but it is a pre-deletion
 * snapshot, not an export: it only runs as part of destructive offboarding, it
 * writes to an R2 key the builder never sees, and - until the same commit as
 * this file - it contained neither of the two things §10 promises. The team
 * archive held `team_soul`, `knowledge_meta` and `activity_log`; the per-agent
 * archive held `agent_meta`, approvals and the approval audit. The agent's
 * instructions, its tasks and its knowledge base were in none of them. The
 * Danger zone's own copy has been telling people to "export anything you need
 * first" the whole time, with nothing on the other end of that sentence.
 *
 * WHY THIS STREAMS. A maxed-out team is 5 agents x 50 documents x 200 KB =
 * ~50 MB of body text, against a 128 MB Worker. Buffering that, then handing
 * `JSON.stringify` a structure that size, is two or three copies of it in
 * memory at once - a limit nobody hits until the one builder who most needs
 * their data out is the one who cannot get it. So the JSON is emitted
 * incrementally and the knowledge bodies are read a page at a time: peak
 * memory is one page (`KNOWLEDGE_PAGE_SIZE` documents), not one team.
 *
 * WHY THE SHAPE IS DECLARED HERE, AWAY FROM THE BINDINGS. Same seam as
 * `team-agents.ts` and `knowledge-store.ts`: `ExportSource` is four async
 * functions, so the whole generator - including the paging loop and the comma
 * placement that makes the JSON valid - is exercised in a plain node test
 * without a Durable Object, a Worker, or R2.
 *
 * WHAT IS DELIBERATELY NOT IN IT is as load-bearing as what is. Stranded owns
 * the end-user relationship (§6: *"Builders can export their agent definition;
 * they cannot export users"*), so no end user, no end user's conversation and
 * no end user's identifier appears in this file - and neither does a single
 * secret, because an export is a file that gets emailed, committed and dropped
 * in a shared drive. `EXPORT_EXCLUDES` ships *inside* the export so the person
 * holding it can see what it is not, rather than assuming a JSON file named
 * after their team contains everything their team has.
 */

/** Bumped only on a breaking change to the shape below. */
export const EXPORT_FORMAT_VERSION = 1;

/**
 * Knowledge documents read per hop.
 *
 * Five 200 KB documents is a ~1 MB ceiling on a single RPC payload and on peak
 * memory here. Larger pages mean fewer round trips and a worse worst case;
 * this side of the trade is the one that cannot fail.
 */
export const KNOWLEDGE_PAGE_SIZE = 5;

export const EXPORT_INCLUDES = [
  "Every agent definition on this team: instructions, enabled tools, scheduled tasks, and listing metadata.",
  "Every knowledge document, in full - the original text, not the embeddings.",
] as const;

export const EXPORT_EXCLUDES = [
  "End users of your agents, their conversations, and their identifiers - Stranded holds the end-user relationship and does not hand it over.",
  "Credentials of any kind: model API keys, connected-account tokens, webhook secrets.",
  "Conversation transcripts, team memory, and the activity log.",
] as const;

export interface ExportAgentSummary {
  name: string;
  displayName: string;
  isPrimary: boolean;
  status: string;
  purpose: string | null;
  category: string | null;
  description: string | null;
  pricingNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExportTask {
  name: string;
  schedule: string;
  timezone: string;
  prompt: string;
  /** Per-task tool override, or null to inherit the agent's own list. */
  tools: string[] | null;
  enabled: boolean;
}

export interface ExportDefinition {
  instructions: string;
  tools: string[];
  tasks: ExportTask[];
  recommendedConnections: unknown[];
  chatRetentionDays: number;
}

export interface ExportKnowledgeDoc {
  id: string;
  title: string;
  sourceKind: string;
  sourceRef: string | null;
  charCount: number;
  chunkCount: number;
  createdAt: string;
  text: string;
}

export interface ExportSource {
  teamId: string;
  teamSlug: string | null;
  /** ISO timestamp, passed in rather than read from the clock so a test can pin it. */
  exportedAt: string;
  listAgents(): Promise<ExportAgentSummary[]>;
  getDefinition(agentName: string): Promise<ExportDefinition>;
  knowledgePage(agentName: string, limit: number, offset: number): Promise<ExportKnowledgeDoc[]>;
}

/**
 * The export, as a sequence of JSON fragments that concatenate into one valid
 * document.
 *
 * Reads are interleaved with the yields on purpose: a definition is fetched
 * only when its agent's turn comes, and a page of documents only when the
 * previous page has already been handed to the response stream.
 */
export async function* exportJsonChunks(source: ExportSource): AsyncGenerator<string> {
  const agents = await source.listAgents();

  yield (
    `{"formatVersion":${EXPORT_FORMAT_VERSION},` +
    `"exportedAt":${JSON.stringify(source.exportedAt)},` +
    `"team":${JSON.stringify({ id: source.teamId, slug: source.teamSlug })},` +
    `"includes":${JSON.stringify(EXPORT_INCLUDES)},` +
    `"excludes":${JSON.stringify(EXPORT_EXCLUDES)},` +
    `"agents":[`
  );

  for (let i = 0; i < agents.length; i++) {
    if (i > 0) yield ",";
    const agent = agents[i];
    const definition = await source.getDefinition(agent.name);

    // The summary and its definition are one object with the knowledge array
    // appended, so the closing brace is dropped and re-added after the
    // documents. `{}` can't occur for a real summary, but an empty object
    // would turn into `{,"knowledge"` - cheaper to handle than to prove
    // impossible for every future caller.
    const head = JSON.stringify({ ...agent, definition });
    yield head === "{}" ? `{"knowledge":[` : `${head.slice(0, -1)},"knowledge":[`;

    let offset = 0;
    let wroteDoc = false;
    // Runs until a short page arrives. Deliberately NOT bounded by
    // MAX_DOCS_PER_AGENT: a cap that is raised later would turn this loop into
    // an export that silently stops halfway, which is the single worst failure
    // this file could have. `offset` advances by the page length, so any source
    // that eventually returns a short page terminates.
    for (;;) {
      const page = await source.knowledgePage(agent.name, KNOWLEDGE_PAGE_SIZE, offset);
      for (const doc of page) {
        yield wroteDoc ? `,${JSON.stringify(doc)}` : JSON.stringify(doc);
        wroteDoc = true;
      }
      if (page.length < KNOWLEDGE_PAGE_SIZE) break;
      offset += page.length;
    }

    yield "]}";
  }

  yield "]}";
}

/**
 * `stranded-<team>-<date>.json`.
 *
 * The slug is sanitized rather than trusted: it reaches a `content-disposition`
 * header, where a quote or a newline is a header-injection primitive, not a
 * cosmetic problem. Falls back to the team id, sanitized the same way.
 */
export function exportFileName(teamSlug: string | null, teamId: string, exportedAt: string): string {
  const safe = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
  const name = safe(teamSlug ?? "") || safe(teamId) || "team";
  const day = /^\d{4}-\d{2}-\d{2}/.exec(exportedAt)?.[0] ?? "export";
  return `stranded-${name}-${day}.json`;
}
