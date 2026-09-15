import { afterEach, describe, expect, it, vi } from "vitest";
import { extractKnowledgeSource, fileNameForUrl } from "./knowledge-source";
import { MAX_SOURCE_BYTES } from "./knowledge-ingest";

function aiWith(result: { format: string; data?: string; error?: string }) {
  return {
    toMarkdown: vi.fn(async () => ({
      id: "1",
      name: "x",
      mimeType: "application/pdf",
      ...result,
    })),
  } as unknown as { AI: Ai }["AI"];
}

const env = (ai: unknown) => ({ AI: ai as Ai });

function jsonRequest(body: unknown) {
  return new Request("https://agent/x", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("pasted text", () => {
  it("passes text straight through", async () => {
    const result = await extractKnowledgeSource(
      jsonRequest({ text: "Refunds within 30 days.", title: "Refunds" }),
      env(aiWith({ format: "markdown", data: "" })),
    );
    expect(result).toMatchObject({
      ok: true,
      text: "Refunds within 30 days.",
      title: "Refunds",
      sourceKind: "text",
      sourceRef: null,
    });
  });

  it("rejects a body with neither text nor url", async () => {
    const result = await extractKnowledgeSource(jsonRequest({}), env(aiWith({ format: "markdown" })));
    expect(result).toMatchObject({ ok: false, status: 400 });
  });

  it("rejects a body that is not JSON at all", async () => {
    const request = new Request("https://agent/x", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "not json",
    });
    expect(await extractKnowledgeSource(request, env(aiWith({ format: "markdown" })))).toMatchObject({
      ok: false,
      status: 400,
    });
  });
});

describe("uploads", () => {
  function upload(file: File) {
    const form = new FormData();
    form.set("file", file);
    return new Request("https://agent/x", { method: "POST", body: form });
  }

  // Round-tripping a CSV or a Markdown file through a document converter
  // rewrites the table the builder is going to ask questions about.
  it("reads a plain-text file directly instead of converting it", async () => {
    const ai = aiWith({ format: "markdown", data: "converted" });
    const result = await extractKnowledgeSource(
      upload(new File(["a,b\n1,2"], "data.csv", { type: "text/csv" })),
      env(ai),
    );
    expect(result).toMatchObject({ ok: true, text: "a,b\n1,2", sourceKind: "file", sourceRef: "data.csv" });
    expect(ai.toMarkdown).not.toHaveBeenCalled();
  });

  it("converts anything else through Workers AI", async () => {
    const ai = aiWith({ format: "markdown", data: "# Handbook" });
    const result = await extractKnowledgeSource(
      upload(new File(["%PDF-1.4"], "handbook.pdf", { type: "application/pdf" })),
      env(ai),
    );
    expect(result).toMatchObject({ ok: true, text: "# Handbook" });
    expect(ai.toMarkdown).toHaveBeenCalled();
  });

  it("reports a conversion failure instead of ingesting an empty document", async () => {
    const result = await extractKnowledgeSource(
      upload(new File(["junk"], "broken.pdf", { type: "application/pdf" })),
      env(aiWith({ format: "error", error: "unsupported" })),
    );
    expect(result).toMatchObject({ ok: false, status: 400 });
    if (!result.ok) expect(result.error).toContain("unsupported");
  });

  it("refuses an oversized upload before converting it", async () => {
    const big = new File([new Uint8Array(MAX_SOURCE_BYTES + 1)], "big.pdf", {
      type: "application/pdf",
    });
    const ai = aiWith({ format: "markdown", data: "x" });
    const result = await extractKnowledgeSource(upload(big), env(ai));
    expect(result).toMatchObject({ ok: false, status: 413 });
    expect(ai.toMarkdown).not.toHaveBeenCalled();
  });

  it("refuses a multipart body with no file attached", async () => {
    const form = new FormData();
    form.set("title", "nothing");
    const request = new Request("https://agent/x", { method: "POST", body: form });
    expect(await extractKnowledgeSource(request, env(aiWith({ format: "markdown" })))).toMatchObject({
      ok: false,
      status: 400,
    });
  });
});

describe("urls", () => {
  // The same SSRF check the custom-MCP and custom-LLM-endpoint paths use.
  it("refuses a non-https URL", async () => {
    const result = await extractKnowledgeSource(
      jsonRequest({ url: "http://example.com/docs" }),
      env(aiWith({ format: "markdown" })),
    );
    expect(result).toMatchObject({ ok: false, status: 400 });
  });

  it("refuses a loopback or private address", async () => {
    for (const url of ["https://127.0.0.1/x", "https://10.0.0.5/x", "https://[::1]/x"]) {
      expect(await extractKnowledgeSource(jsonRequest({ url }), env(aiWith({ format: "markdown" })))).toMatchObject({
        ok: false,
        status: 400,
      });
    }
  });

  it("converts a fetched page and records the URL as the source", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<h1>Docs</h1>", { headers: { "content-type": "text/html" } })),
    );
    const result = await extractKnowledgeSource(
      jsonRequest({ url: "https://example.com/docs" }),
      env(aiWith({ format: "markdown", data: "# Docs" })),
    );
    expect(result).toMatchObject({
      ok: true,
      text: "# Docs",
      sourceKind: "url",
      sourceRef: "https://example.com/docs",
    });
  });

  it("reads a plain-text URL without conversion", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("raw notes", { headers: { "content-type": "text/plain" } })),
    );
    const ai = aiWith({ format: "markdown", data: "converted" });
    const result = await extractKnowledgeSource(jsonRequest({ url: "https://example.com/a.txt" }), env(ai));
    expect(result).toMatchObject({ ok: true, text: "raw notes" });
    expect(ai.toMarkdown).not.toHaveBeenCalled();
  });

  // A 403 challenge page ingested as knowledge is worse than an error: it is a
  // document that exists, has a title, and answers nothing.
  it("refuses a non-2xx response rather than ingesting the error page", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("denied", { status: 403 })));
    expect(
      await extractKnowledgeSource(jsonRequest({ url: "https://example.com/x" }), env(aiWith({ format: "markdown" }))),
    ).toMatchObject({ ok: false, status: 502 });
  });

  it("reports a fetch that never completed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("timed out");
      }),
    );
    const result = await extractKnowledgeSource(
      jsonRequest({ url: "https://example.com/x" }),
      env(aiWith({ format: "markdown" })),
    );
    expect(result).toMatchObject({ ok: false, status: 502 });
  });

  // content-length bounds the honest case; a chunked response has none, so the
  // check after reading is the one that actually holds.
  it("refuses an oversized body even when no content-length was declared", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(new Uint8Array(MAX_SOURCE_BYTES + 1), {
        headers: { "content-type": "text/html" },
      })),
    );
    expect(
      await extractKnowledgeSource(jsonRequest({ url: "https://example.com/x" }), env(aiWith({ format: "markdown" }))),
    ).toMatchObject({ ok: false, status: 413 });
  });
});

describe("fileNameForUrl", () => {
  it("keeps a real extension so the converter dispatches correctly", () => {
    expect(fileNameForUrl("https://example.com/manual.pdf", "application/pdf")).toBe("page.pdf");
  });

  it("falls back to html for an extensionless path", () => {
    expect(fileNameForUrl("https://example.com/docs/getting-started", "text/html")).toBe("page.html");
  });

  it("uses the mime type when the path says nothing", () => {
    expect(fileNameForUrl("https://example.com/download", "application/pdf")).toBe("page.pdf");
  });
});
