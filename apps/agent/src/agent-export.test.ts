import { describe, expect, it } from "vitest";
import {
  EXPORT_FORMAT_VERSION,
  KNOWLEDGE_PAGE_SIZE,
  exportFileName,
  exportJsonChunks,
  type ExportAgentSummary,
  type ExportDefinition,
  type ExportKnowledgeDoc,
  type ExportSource,
} from "./agent-export";

function summary(name: string, over: Partial<ExportAgentSummary> = {}): ExportAgentSummary {
  return {
    name,
    displayName: name,
    isPrimary: false,
    status: "active",
    purpose: null,
    category: null,
    description: null,
    pricingNote: null,
    createdAt: "2026-09-01T00:00:00Z",
    updatedAt: "2026-09-02T00:00:00Z",
    ...over,
  };
}

function definition(over: Partial<ExportDefinition> = {}): ExportDefinition {
  return {
    instructions: "Answer refund questions.",
    tools: ["imap"],
    tasks: [],
    recommendedConnections: [],
    chatRetentionDays: 0,
    ...over,
  };
}

function doc(id: string, text = "body"): ExportKnowledgeDoc {
  return {
    id,
    title: `doc ${id}`,
    sourceKind: "text",
    sourceRef: null,
    charCount: text.length,
    chunkCount: 1,
    createdAt: "2026-09-03T00:00:00Z",
    text,
  };
}

/** A source backed by plain objects, with every call recorded. */
function source(
  agents: ExportAgentSummary[],
  docsByAgent: Record<string, ExportKnowledgeDoc[]> = {},
  over: Partial<ExportSource> = {},
) {
  const calls: Array<{ agent: string; limit: number; offset: number }> = [];
  const src: ExportSource = {
    teamId: "team_1",
    teamSlug: "acme",
    exportedAt: "2026-09-15T10:00:00.000Z",
    listAgents: async () => agents,
    getDefinition: async () => definition(),
    knowledgePage: async (agent, limit, offset) => {
      calls.push({ agent, limit, offset });
      return (docsByAgent[agent] ?? []).slice(offset, offset + limit);
    },
    ...over,
  };
  return { src, calls };
}

async function collect(src: ExportSource): Promise<string> {
  let out = "";
  for await (const chunk of exportJsonChunks(src)) out += chunk;
  return out;
}

describe("exportJsonChunks", () => {
  it("emits a valid, parseable document with no agents", async () => {
    const { src } = source([]);
    const parsed = JSON.parse(await collect(src));
    expect(parsed.formatVersion).toBe(EXPORT_FORMAT_VERSION);
    expect(parsed.team).toEqual({ id: "team_1", slug: "acme" });
    expect(parsed.agents).toEqual([]);
  });

  it("carries the definition and every knowledge document in full", async () => {
    const { src } = source([summary("support")], { support: [doc("d1", "the whole body")] });
    const parsed = JSON.parse(await collect(src));
    expect(parsed.agents).toHaveLength(1);
    expect(parsed.agents[0].name).toBe("support");
    expect(parsed.agents[0].definition.instructions).toBe("Answer refund questions.");
    // The point of storing the source text rather than only the embeddings -
    // if this is ever a preview, the export is not an export.
    expect(parsed.agents[0].knowledge[0].text).toBe("the whole body");
  });

  it("pages through knowledge instead of reading a whole agent at once", async () => {
    const many = Array.from({ length: KNOWLEDGE_PAGE_SIZE * 2 + 1 }, (_, i) => doc(`d${i}`));
    const { src, calls } = source([summary("support")], { support: many });
    const parsed = JSON.parse(await collect(src));

    expect(parsed.agents[0].knowledge.map((d: ExportKnowledgeDoc) => d.id)).toEqual(
      many.map((d) => d.id),
    );
    // Three hops: two full pages, then the short one that ends the loop.
    expect(calls).toEqual([
      { agent: "support", limit: KNOWLEDGE_PAGE_SIZE, offset: 0 },
      { agent: "support", limit: KNOWLEDGE_PAGE_SIZE, offset: KNOWLEDGE_PAGE_SIZE },
      { agent: "support", limit: KNOWLEDGE_PAGE_SIZE, offset: KNOWLEDGE_PAGE_SIZE * 2 },
    ]);
    // Never more than one page resident at a time.
    expect(Math.max(...calls.map((c) => c.limit))).toBe(KNOWLEDGE_PAGE_SIZE);
  });

  it("stops after a page that exactly empties the table", async () => {
    const exact = Array.from({ length: KNOWLEDGE_PAGE_SIZE }, (_, i) => doc(`d${i}`));
    const { src, calls } = source([summary("support")], { support: exact });
    const parsed = JSON.parse(await collect(src));
    expect(parsed.agents[0].knowledge).toHaveLength(KNOWLEDGE_PAGE_SIZE);
    // A full final page can't be distinguished from a full middle one, so one
    // extra empty read is expected - and is what terminates the loop.
    expect(calls).toHaveLength(2);
  });

  it("separates agents correctly, and asks for each one's own documents", async () => {
    const { src } = source([summary("a"), summary("b"), summary("c")], {
      a: [doc("a1")],
      b: [],
      c: [doc("c1"), doc("c2")],
    });
    const parsed = JSON.parse(await collect(src));
    expect(parsed.agents.map((a: { name: string }) => a.name)).toEqual(["a", "b", "c"]);
    expect(parsed.agents[1].knowledge).toEqual([]);
    expect(parsed.agents[2].knowledge.map((d: ExportKnowledgeDoc) => d.id)).toEqual(["c1", "c2"]);
  });

  it("stays valid JSON when text contains braces, quotes and newlines", async () => {
    const nasty = '}]},"agents":[{"name":"injected"\n\\ end';
    const { src } = source([summary("support", { purpose: nasty })], {
      support: [doc("d1", nasty)],
    });
    const parsed = JSON.parse(await collect(src));
    expect(parsed.agents).toHaveLength(1);
    expect(parsed.agents[0].purpose).toBe(nasty);
    expect(parsed.agents[0].knowledge[0].text).toBe(nasty);
  });

  it("names what it does not contain, inside the file itself", async () => {
    const { src } = source([]);
    const parsed = JSON.parse(await collect(src));
    const excludes = (parsed.excludes as string[]).join(" ").toLowerCase();
    expect(excludes).toContain("end user");
    expect(excludes).toContain("credential");
  });

  it("fetches a definition per agent, and only when that agent's turn comes", async () => {
    const asked: string[] = [];
    const { src } = source([summary("a"), summary("b")], {}, {
      getDefinition: async (name) => {
        asked.push(name);
        return definition();
      },
    });
    const gen = exportJsonChunks(src);
    await gen.next(); // header only
    expect(asked).toEqual([]);
    await gen.next(); // first agent's head
    expect(asked).toEqual(["a"]);
    for await (const _ of gen) void _;
    expect(asked).toEqual(["a", "b"]);
  });
});

describe("exportFileName", () => {
  it("uses the slug and the date", () => {
    expect(exportFileName("acme", "team_1", "2026-09-15T10:00:00.000Z")).toBe(
      "stranded-acme-2026-09-15.json",
    );
  });

  it("falls back to the team id when there is no slug", () => {
    expect(exportFileName(null, "team_XYZ", "2026-09-15T10:00:00.000Z")).toBe(
      "stranded-team-xyz-2026-09-15.json",
    );
  });

  it("strips anything that could break out of a content-disposition header", () => {
    const name = exportFileName('a"; rm -rf /\r\nX-Evil: 1', "team_1", "2026-09-15T00:00:00Z");
    // The dangerous characters are what has to go, not the words around them:
    // the quote, the semicolon and the CRLF that would have started a second
    // header are all collapsed into separators.
    expect(name).toBe("stranded-a-rm-rf-x-evil-1-2026-09-15.json");
    expect(name).not.toMatch(/["\r\n;]/);
  });

  it("survives a slug with nothing usable in it", () => {
    expect(exportFileName("???", "###", "2026-09-15T00:00:00Z")).toBe(
      "stranded-team-2026-09-15.json",
    );
  });
});
