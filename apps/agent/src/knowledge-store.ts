import type { SqlTaggedTemplate } from "./team-agents";

/**
 * The document registry behind `search_knowledge` - what a builder ingested,
 * where it came from, and how many vectors it turned into.
 *
 * ON THE TEAM DO, NOT THE AGENT DO, and that is the whole point. Knowledge
 * belongs to the agent DEFINITION, so the builder's own instance and every
 * end user's instance of a public agent read exactly the same set - the same
 * reasoning that made `agent_profile` shared rather than copied, and the same
 * mistake avoided (a clone-and-resync scheme was built, shipped and reworked
 * inside a day when its drift showed up in the first hour of testing).
 *
 * THE TEXT IS STORED HERE IN FULL. It would be smaller not to - the chunks
 * are already in Vectorize's metadata, which is what searches actually read -
 * but then the embeddings would be the only copy of the document, and
 * changing the embedding model, the chunk size or the overlap would mean
 * asking every builder to find and re-upload their sources. MAX_DOC_CHARS
 * caps a document at 200 KB against a Durable Object with 10 GB, so the cost
 * of keeping it is not the thing to optimise here.
 *
 * Same "query logic in its own module, DDL in TeamDO.ensureReady" split as
 * team-agents.ts, for the same reason: this repo has no
 * @cloudflare/vitest-pool-workers, so keeping the SQL here lets it be tested
 * against real embedded SQLite instead of a hand-rolled fake.
 */

export interface KnowledgeDocRow {
  id: string;
  agent_name: string;
  title: string;
  /** "text" (pasted), "file" (uploaded) or "url" (fetched). */
  source_kind: string;
  /** The URL or the original filename; NULL for pasted text. */
  source_ref: string | null;
  body: string;
  char_count: number;
  chunk_count: number;
  created_by: string;
  created_at: string;
}

/** What a list call returns - every column except the body. */
export type KnowledgeDocSummary = Omit<KnowledgeDocRow, "body"> & { preview: string };

/** How much of a document the list view shows. */
export const PREVIEW_CHARS = 240;

export function listKnowledgeDocs(
  sql: SqlTaggedTemplate,
  agentName: string,
): KnowledgeDocSummary[] {
  // `substr` rather than selecting `body` and slicing in JS: a list of fifty
  // 200 KB documents is 10 MB crossing the RPC boundary to render a preview.
  const rows = sql<Omit<KnowledgeDocRow, "body"> & { preview: string }>`
    SELECT id, agent_name, title, source_kind, source_ref, char_count, chunk_count,
           created_by, created_at, substr(body, 1, ${PREVIEW_CHARS}) AS preview
      FROM agent_knowledge_docs
     WHERE agent_name = ${agentName}
     ORDER BY created_at DESC`;
  return rows;
}

export function countKnowledgeDocs(sql: SqlTaggedTemplate, agentName: string): number {
  const rows = sql<{ n: number }>`
    SELECT count(*) AS n FROM agent_knowledge_docs WHERE agent_name = ${agentName}`;
  return Number(rows[0]?.n ?? 0);
}

export function getKnowledgeDoc(
  sql: SqlTaggedTemplate,
  agentName: string,
  id: string,
): KnowledgeDocRow | null {
  // Scoped by agent name as well as id, always. The id alone is unique, so
  // this looks redundant - it is not: it is what stops a route that resolved
  // one agent from deleting a document belonging to another agent on the same
  // team because an id was passed in the URL.
  const rows = sql<KnowledgeDocRow>`
    SELECT * FROM agent_knowledge_docs WHERE agent_name = ${agentName} AND id = ${id}`;
  return rows[0] ?? null;
}

export function insertKnowledgeDoc(sql: SqlTaggedTemplate, row: KnowledgeDocRow): void {
  sql`INSERT INTO agent_knowledge_docs
        (id, agent_name, title, source_kind, source_ref, body, char_count, chunk_count,
         created_by, created_at)
      VALUES
        (${row.id}, ${row.agent_name}, ${row.title}, ${row.source_kind}, ${row.source_ref},
         ${row.body}, ${row.char_count}, ${row.chunk_count}, ${row.created_by}, ${row.created_at})`;
}

export function deleteKnowledgeDoc(sql: SqlTaggedTemplate, agentName: string, id: string): void {
  sql`DELETE FROM agent_knowledge_docs WHERE agent_name = ${agentName} AND id = ${id}`;
}

/**
 * One page of documents WITH their bodies, for the export (agent-export.ts).
 *
 * The one query here that deliberately returns `body`, and the reason it is
 * paged at all: fifty 200 KB documents is 10 MB in a single RPC payload, for
 * one agent. `created_at ASC` rather than the list view's DESC because this is
 * an archive ordering, and because a stable ascending sort is what makes
 * OFFSET paging safe against a concurrent insert - a new document lands at the
 * end, where it cannot shift a page the caller has already read.
 */
export function exportKnowledgeDocs(
  sql: SqlTaggedTemplate,
  agentName: string,
  limit: number,
  offset: number,
): KnowledgeDocRow[] {
  return sql<KnowledgeDocRow>`
    SELECT id, agent_name, title, source_kind, source_ref, body, char_count, chunk_count,
           created_by, created_at
      FROM agent_knowledge_docs
     WHERE agent_name = ${agentName}
     ORDER BY created_at ASC, id ASC
     LIMIT ${limit} OFFSET ${offset}`;
}

/**
 * Every document for an agent, ids and chunk counts only.
 *
 * Used by the two paths that have to clean up Vectorize - deleting an agent,
 * and offboarding a team - because the vector ids can only be rebuilt from
 * the chunk counts (see `vectorIdsForDocument`).
 */
export function knowledgeDocRefs(
  sql: SqlTaggedTemplate,
  agentName: string,
): Array<{ id: string; chunk_count: number }> {
  return sql<{ id: string; chunk_count: number }>`
    SELECT id, chunk_count FROM agent_knowledge_docs WHERE agent_name = ${agentName}`;
}

/** Every agent on this team that has any knowledge at all. */
export function agentsWithKnowledge(sql: SqlTaggedTemplate): string[] {
  const rows = sql<{ agent_name: string }>`
    SELECT DISTINCT agent_name FROM agent_knowledge_docs`;
  return rows.map((r) => r.agent_name);
}
