// Tier 1 of the pivot doc's capability roadmap (§9): "retrieval over an
// ingested knowledge base". The pure half - chunking, scoping, id shapes and
// every cap - kept free of both bindings so it is directly unit-testable,
// same reasoning as tools/propose-config.ts and memory.ts's gates.
//
// THIS IS NOT TEAM MEMORY, AND THE TWO MUST NOT MERGE. Team memory is the
// four-rule curated write path (KB §9a.6) with a standing "no vector/semantic
// memory" decision on it; this is a builder's own ingested reference
// material for one agent. CLAUDE.md names them as separate stores in the same
// breath as the ban, so the ban does not reach here - but the separation is
// load-bearing and is enforced in three places: a different physical store
// (Vectorize, not `team_knowledge`), a different retrieval tool
// (`search_knowledge`, not `recall`), and a gate in memory.ts that stops
// retrieved material being extracted back into team memory as if a human had
// said it.

/**
 * Target size of one chunk, in characters.
 *
 * Reasoned, not measured, and the reasoning is the embedding model's: bge
 * encodes a chunk into ONE vector, so a chunk covering three unrelated topics
 * has a vector that is close to none of them. ~1000 characters is roughly a
 * long paragraph or a short section - small enough to be about one thing,
 * large enough that the answer is usually inside a single hit rather than
 * spread across four.
 *
 * It also has to stay far below Vectorize's 10 KiB per-vector metadata limit,
 * because the chunk text is carried in the vector's own metadata rather than
 * fetched back out of SQLite on every search. 1000 characters plus a title is
 * about a tenth of that.
 */
export const CHUNK_TARGET_CHARS = 1000;

/**
 * How much of the previous chunk each chunk repeats.
 *
 * Without overlap a sentence that straddles a boundary is in neither chunk's
 * embedding as a whole thought, and that sentence is disproportionately often
 * the one carrying the definition ("A widget is ...") because that is how
 * prose introduces things. 150 characters is about a sentence and a half.
 */
export const CHUNK_OVERLAP_CHARS = 150;

/**
 * Hard structural caps, distinct from the rate cap.
 *
 * A rate cap bounds how fast; these bound how much, which is the one that
 * matters for a store with no per-team billing behind it yet. Both are
 * deliberately low for a first release - raising a cap later is a one-line
 * change that upsets nobody, and lowering one takes documents away from a
 * builder who already loaded them.
 */
export const MAX_DOC_CHARS = 200_000;
export const MAX_DOCS_PER_AGENT = 50;
/** What a single URL or upload may pull in before it is refused, in bytes. */
export const MAX_SOURCE_BYTES = 8 * 1024 * 1024;

/** Vectorize hard limit; ids longer than this are rejected by the service. */
export const MAX_VECTOR_ID_BYTES = 64;

/**
 * How many chunks go to Workers AI in one embedding call.
 *
 * bge takes `text: string[]`, so this is a payload-size choice rather than an
 * API limit: 32 chunks at ~1000 characters is ~32 KB up and ~100 KB of floats
 * back, which is a comfortable single request.
 */
export const EMBED_BATCH_SIZE = 32;

/** Vectorize's own per-call upsert ceiling from a Worker. */
export const UPSERT_BATCH_SIZE = 500;

export type KnowledgeChunk = { index: number; text: string };

/**
 * Splits a document into overlapping chunks on the best boundary available.
 *
 * Paragraph first, then sentence, then a hard cut. The hard cut is not a
 * fallback nobody hits - minified JSON, a CSV row, and a table pasted out of
 * a spreadsheet are all one "paragraph" thousands of characters long, and all
 * three are things a builder will paste on day one.
 */
export function chunkText(
  input: string,
  opts: { targetChars?: number; overlapChars?: number } = {},
): KnowledgeChunk[] {
  const target = opts.targetChars ?? CHUNK_TARGET_CHARS;
  const overlap = Math.min(opts.overlapChars ?? CHUNK_OVERLAP_CHARS, Math.floor(target / 2));
  const text = input.replace(/\r\n/g, "\n").trim();
  if (!text) return [];

  // Pieces are cut to leave room for the overlap that will be prepended to
  // them. Without this the target is not a bound at all: a full-size piece
  // plus a full-size tail plus the separator overshoots by `overlap + 2`,
  // which the first version of this did - caught by the test asserting that
  // no chunk exceeds the target, not by reading the code.
  const pieceBudget = Math.max(1, target - overlap - 2);
  const pieces = splitToPieces(text, pieceBudget);
  const chunks: string[] = [];
  let current = "";
  for (const piece of pieces) {
    if (!current) {
      current = piece;
      continue;
    }
    if (current.length + 2 + piece.length <= target) {
      current = `${current}\n\n${piece}`;
      continue;
    }
    chunks.push(current);
    // The overlap is taken from the END of the chunk just closed, on a word
    // boundary so a chunk never opens mid-token.
    const tail = overlap > 0 ? tailWords(current, overlap) : "";
    current = tail ? `${tail}\n\n${piece}` : piece;
  }
  if (current) chunks.push(current);

  return chunks
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .map((text, index) => ({ index, text }));
}

function splitToPieces(text: string, target: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split(/\n{2,}/)) {
    const trimmed = paragraph.trim();
    if (!trimmed) continue;
    if (trimmed.length <= target) {
      out.push(trimmed);
      continue;
    }
    // Too long for one chunk: try sentences, and hard-cut whatever is still
    // oversized after that.
    let buffer = "";
    for (const sentence of trimmed.split(/(?<=[.!?])\s+/)) {
      if (sentence.length > target) {
        if (buffer) {
          out.push(buffer);
          buffer = "";
        }
        for (let i = 0; i < sentence.length; i += target) {
          out.push(sentence.slice(i, i + target));
        }
        continue;
      }
      if (!buffer) {
        buffer = sentence;
      } else if (buffer.length + 1 + sentence.length <= target) {
        buffer = `${buffer} ${sentence}`;
      } else {
        out.push(buffer);
        buffer = sentence;
      }
    }
    if (buffer) out.push(buffer);
  }
  return out;
}

function tailWords(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const slice = text.slice(text.length - maxChars);
  const space = slice.search(/\s/);
  return space === -1 ? slice : slice.slice(space + 1);
}

/**
 * The tenant filter, as a fixed-width opaque string.
 *
 * WHY A HASH AND NOT `${teamId}:${agentName}`. Vectorize indexes only the
 * first 64 BYTES of a string metadata property, silently, and a filter
 * matches against that truncation. A better-auth organization id is already
 * ~32 characters before an agent name is appended, so the natural key would
 * sit close enough to the cliff that a long agent name could push two
 * different agents onto the same truncated prefix - which is not a bad search
 * result, it is one team's documents answering another team's question. A
 * 32-hex-character digest is 32 bytes, half the budget, and cannot drift into
 * that failure as names get longer.
 *
 * The same reasoning rules out namespaces, which have their own 64-byte limit
 * and are additionally capped at 50,000 per index - a ceiling on the number
 * of agents the whole platform could ever host.
 *
 * 128 bits of SHA-256. Not a secret and not doing security work: both inputs
 * are already known to anyone who can call this, and the property it needs is
 * collision resistance between tenants, which 128 bits gives with enormous
 * margin.
 */
export async function scopeKey(teamId: string, agentName: string): Promise<string> {
  // LENGTH-PREFIXED, not separated by a character assumed to be absent. The
  // first version of this joined with a newline and said in a comment that
  // neither input could contain one; the test written against that claim
  // showed ("a\nb", "c") and ("a", "b\nc") hashing identically. Both inputs
  // are validated elsewhere and neither should ever contain a newline today -
  // which is exactly the kind of assumption that stops being true silently,
  // in a function whose whole job is keeping one team's documents away from
  // another's. A length prefix makes the encoding unambiguous for any input
  // at all, so there is nothing left to assume.
  const data = new TextEncoder().encode(`${teamId.length}:${teamId}:${agentName}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest).slice(0, 16)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * A vector's id: scope, document, chunk. 32 + 1 + up to 24 + 1 + up to 4 - so
 * a document id is capped below at a width that keeps this under Vectorize's
 * 64-byte limit with room to spare.
 */
export function vectorIdFor(scope: string, docId: string, chunkIndex: number): string {
  return `${scope}:${docId}:${chunkIndex}`;
}

/**
 * Every vector id for a document, rebuilt from the chunk count recorded when
 * it was ingested.
 *
 * This is why `chunk_count` is a column rather than something derived: it is
 * what makes deletion exact. Vectorize has no "delete everything matching this
 * filter" - only `deleteByIds` - so without the count there is no way to name
 * the vectors to remove, and a deleted document would keep answering searches.
 */
export function vectorIdsForDocument(scope: string, docId: string, chunkCount: number): string[] {
  return Array.from({ length: chunkCount }, (_, i) => vectorIdFor(scope, docId, i));
}

/** 12 hex characters - 48 bits, short enough to keep the vector id small. */
export function newDocumentId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * A title the builder did not have to type.
 *
 * Pasted text has no name of its own, and "Untitled" repeated eleven times is
 * a list nobody can act on. The first non-empty line, stripped of Markdown
 * heading syntax, is right far more often than it is wrong.
 */
export function deriveTitle(text: string, fallback: string): string {
  const firstLine = text
    .split("\n")
    .map((line) => line.replace(/^#{1,6}\s*/, "").trim())
    .find((line) => line.length > 0);
  if (!firstLine) return fallback;
  return firstLine.length > 120 ? `${firstLine.slice(0, 117)}...` : firstLine;
}

export type IngestRejection = { ok: false; error: string };
export type IngestAcceptance = { ok: true; text: string };

/**
 * The size and emptiness checks every ingestion path shares, in one place so
 * paste, upload and URL cannot disagree about what is too big.
 */
export function validateDocumentText(text: string, existingDocCount: number): IngestRejection | IngestAcceptance {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, error: "There was no readable text in that." };
  }
  if (trimmed.length > MAX_DOC_CHARS) {
    return {
      ok: false,
      error: `That is ${trimmed.length.toLocaleString()} characters; the limit is ${MAX_DOC_CHARS.toLocaleString()}. Split it into smaller documents.`,
    };
  }
  if (existingDocCount >= MAX_DOCS_PER_AGENT) {
    return {
      ok: false,
      error: `This agent already has ${MAX_DOCS_PER_AGENT} knowledge documents, which is the limit. Remove one first.`,
    };
  }
  return { ok: true, text: trimmed };
}

/**
 * Batches, as a pure helper so the embedding and upsert loops are testable
 * without either binding.
 */
export function batched<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
