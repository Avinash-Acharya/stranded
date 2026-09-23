/**
 * HOW MUCH DOCUMENT TEXT MAY BE CONVERTED IN A DAY (23 Sep 2026).
 *
 * Every conversion runs `AI.toMarkdown` on OUR Workers AI account, not on the
 * builder's model key, and until now only the per-file size was capped. A
 * customer could post an 8 MB file as often as the edge limiter let them, and
 * none of it was counted as a run. These are daily budgets on top of the
 * per-file caps, and they are only spent by an attempt that is allowed:
 *
 *   - a CUSTOMER: `END_USER_DOCUMENTS_PER_DAY` files and
 *     `END_USER_DOCUMENT_BYTES_PER_DAY` bytes, counted on their own instance,
 *     so one customer can never spend another's allowance;
 *   - a BUILDER'S TEAM: `KNOWLEDGE_BYTES_PER_DAY` bytes of knowledge sources,
 *     alongside the existing hourly upload count.
 *
 * Per-file caps, for reference (not defined here): 8 MB per customer document
 * (document-upload.ts), trimmed to 20,000 characters before a turn; 8 MB per
 * knowledge source (knowledge-ingest.ts), trimmed to 200,000 characters, with
 * at most 50 documents per agent.
 */
export const END_USER_DOCUMENTS_PER_DAY = 20;
export const END_USER_DOCUMENT_BYTES_PER_DAY = 40 * 1024 * 1024;
export const KNOWLEDGE_BYTES_PER_DAY = 200 * 1024 * 1024;
export const DAY_MS = 24 * 60 * 60 * 1000;

export function megabytes(bytes: number): string {
  return `${Math.round(bytes / 1024 / 1024)} MB`;
}
