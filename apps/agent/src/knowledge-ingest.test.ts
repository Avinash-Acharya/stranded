import { describe, expect, it } from "vitest";
import {
  batched,
  chunkText,
  CHUNK_TARGET_CHARS,
  deriveTitle,
  MAX_DOC_CHARS,
  MAX_DOCS_PER_AGENT,
  MAX_VECTOR_ID_BYTES,
  newDocumentId,
  scopeKey,
  validateDocumentText,
  vectorIdFor,
  vectorIdsForDocument,
} from "./knowledge-ingest";

describe("chunkText", () => {
  it("returns nothing for empty or whitespace input", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n\n  ")).toEqual([]);
  });

  it("keeps a short document as one chunk", () => {
    const chunks = chunkText("A short note about refunds.");
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toEqual({ index: 0, text: "A short note about refunds." });
  });

  it("packs several small paragraphs together rather than one chunk each", () => {
    const doc = Array.from({ length: 6 }, (_, i) => `Paragraph ${i} about widgets.`).join("\n\n");
    const chunks = chunkText(doc);
    expect(chunks).toHaveLength(1);
  });

  it("splits a long document and numbers the chunks in order", () => {
    const paragraph = `${"word ".repeat(100)}\n\n`;
    const chunks = chunkText(paragraph.repeat(12));
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.map((c) => c.index)).toEqual(chunks.map((_, i) => i));
  });

  // The defining property: a chunk is one vector, so an oversized chunk is a
  // vector that is about nothing in particular.
  it("never emits a chunk far past the target", () => {
    const chunks = chunkText("x".repeat(20_000));
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(CHUNK_TARGET_CHARS);
    }
  });

  // Minified JSON, a CSV row and a pasted spreadsheet are all one "paragraph"
  // with no sentence boundaries. The hard cut is not a rare fallback.
  it("hard-splits a single unbroken run of text", () => {
    const chunks = chunkText("a".repeat(5_000));
    expect(chunks.length).toBeGreaterThanOrEqual(5);
    expect(chunks.map((c) => c.text).join("")).toContain("aaaa");
  });

  it("carries overlap forward so a boundary sentence is whole somewhere", () => {
    const first = "alpha ".repeat(150).trim();
    const second = "Distinctive closing sentence about reimbursement.";
    const chunks = chunkText(`${first}\n\n${second}`, { targetChars: 400, overlapChars: 100 });
    expect(chunks.length).toBeGreaterThan(1);
    // The second chunk opens with tail text from the first, not cold.
    expect(chunks[1].text.startsWith("alpha")).toBe(true);
  });

  it("does not open a chunk mid-word", () => {
    const chunks = chunkText("supercalifragilistic ".repeat(200), {
      targetChars: 300,
      overlapChars: 80,
    });
    for (const chunk of chunks.slice(1)) {
      // Every word in this document is the same; a mid-word cut would show up
      // as a leading fragment that is not the whole word.
      const firstWord = chunk.text.split(/\s/)[0];
      expect(["supercalifragilistic", "supercalifragilistic"]).toContain(firstWord);
    }
  });

  it("caps the overlap at half the target so a chunk cannot be mostly repeat", () => {
    const chunks = chunkText("beta ".repeat(500), { targetChars: 200, overlapChars: 10_000 });
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(200);
    }
  });

  it("normalises CRLF so a Windows paste chunks the same as a Unix one", () => {
    const crlf = chunkText("First para.\r\n\r\nSecond para.");
    const lf = chunkText("First para.\n\nSecond para.");
    expect(crlf).toEqual(lf);
  });
});

describe("scopeKey", () => {
  it("is deterministic", async () => {
    expect(await scopeKey("org_1", "support")).toBe(await scopeKey("org_1", "support"));
  });

  it("separates two agents on the same team", async () => {
    expect(await scopeKey("org_1", "support")).not.toBe(await scopeKey("org_1", "sales"));
  });

  it("separates the same agent name on two teams", async () => {
    expect(await scopeKey("org_1", "support")).not.toBe(await scopeKey("org_2", "support"));
  });

  // The whole reason this is a hash: Vectorize indexes only the first 64 bytes
  // of a string property and matches filters against that truncation, so the
  // scope must be comfortably short whatever the inputs are.
  it("is 32 bytes regardless of how long the inputs are", async () => {
    const short = await scopeKey("a", "b");
    const long = await scopeKey("org_".padEnd(200, "x"), "agent_".padEnd(200, "y"));
    expect(short).toHaveLength(32);
    expect(long).toHaveLength(32);
  });

  // ("a\nb", "c") and ("a", "b\nc") must not collide - which is why the
  // separator is a character neither input can contain.
  it("cannot be confused by a separator in the inputs", async () => {
    expect(await scopeKey("a\nb", "c")).not.toBe(await scopeKey("a", "b\nc"));
  });
});

describe("vector ids", () => {
  it("stays inside Vectorize's 64-byte id limit for realistic inputs", async () => {
    const scope = await scopeKey("org_01JQ8ZK3M4N5P6Q7R8S9T0UVWX", "a".repeat(60));
    const id = vectorIdFor(scope, newDocumentId(), 9999);
    expect(new TextEncoder().encode(id).length).toBeLessThanOrEqual(MAX_VECTOR_ID_BYTES);
  });

  it("rebuilds exactly the ids that were written", () => {
    const written = [0, 1, 2].map((i) => vectorIdFor("scope", "doc", i));
    expect(vectorIdsForDocument("scope", "doc", 3)).toEqual(written);
  });

  it("rebuilds nothing for a document with no chunks", () => {
    expect(vectorIdsForDocument("scope", "doc", 0)).toEqual([]);
  });

  it("mints distinct document ids", () => {
    const ids = new Set(Array.from({ length: 200 }, () => newDocumentId()));
    expect(ids.size).toBe(200);
  });
});

describe("deriveTitle", () => {
  it("uses the first non-empty line", () => {
    expect(deriveTitle("\n\nRefund policy\n\nWe refund within 30 days.", "x")).toBe("Refund policy");
  });

  it("strips Markdown heading syntax", () => {
    expect(deriveTitle("## Refund policy\n\nbody", "x")).toBe("Refund policy");
  });

  it("falls back when there is no text to take a title from", () => {
    expect(deriveTitle("   \n  \n", "notes.pdf")).toBe("notes.pdf");
  });

  it("truncates a first line that is really a paragraph", () => {
    const title = deriveTitle("z".repeat(500), "x");
    expect(title).toHaveLength(120);
    expect(title.endsWith("...")).toBe(true);
  });
});

describe("validateDocumentText", () => {
  it("accepts ordinary text and trims it", () => {
    expect(validateDocumentText("  hello  ", 0)).toEqual({ ok: true, text: "hello" });
  });

  it("rejects an empty document", () => {
    expect(validateDocumentText("   ", 0).ok).toBe(false);
  });

  it("rejects a document past the character cap", () => {
    const result = validateDocumentText("x".repeat(MAX_DOC_CHARS + 1), 0);
    expect(result.ok).toBe(false);
  });

  it("rejects once the agent is already at its document cap", () => {
    const result = validateDocumentText("fine", MAX_DOCS_PER_AGENT);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(String(MAX_DOCS_PER_AGENT));
  });

  it("allows the last document under the cap", () => {
    expect(validateDocumentText("fine", MAX_DOCS_PER_AGENT - 1).ok).toBe(true);
  });
});

describe("batched", () => {
  it("splits evenly and keeps order", () => {
    expect(batched([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("returns nothing for an empty list", () => {
    expect(batched([], 10)).toEqual([]);
  });
});
