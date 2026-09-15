import { MAX_SOURCE_BYTES } from "./knowledge-ingest";
import { rejectUnsafeVendorUrl } from "./vendor-url";

/**
 * Turning what a builder gave us into plain text - the three ingestion paths
 * Pickaxe made table stakes and the pivot doc's build order names as worth
 * borrowing: "paste text, upload a file, point at a URL".
 *
 * Everything downstream of this is identical for all three (validate, meter,
 * chunk, embed, index), which is the point: the three cannot disagree about
 * what is too big or what counts against a cap, because only this module
 * knows they were ever different.
 *
 * WHAT COMES OUT IS UNTRUSTED. Two of the three paths produce text nobody on
 * the team wrote, and a URL fetch is the textbook prompt-injection vector this
 * codebase already treats as a live threat (KB §16). Nothing here sanitises
 * it - that is not possible on arbitrary prose - so the defence is downstream
 * and structural: it is framed as reference data at the one place a model
 * sees it (`renderKnowledgeHits`), and it is fenced out of team memory by
 * `isDurableFactCandidate`'s `retrievedText` gate.
 */

export type ExtractedSource = {
  ok: true;
  text: string;
  title?: string;
  sourceKind: "text" | "file" | "url";
  sourceRef: string | null;
};

export type ExtractionFailure = { ok: false; error: string; status: number };

/**
 * Formats a text conversion can already read as-is, so `AI.toMarkdown` is not
 * called on them.
 *
 * Not an optimisation - a correctness fix. Round-tripping a CSV or a Markdown
 * file through a document converter reformats it, and for a CSV in particular
 * that means rewriting the table the builder is going to ask questions about.
 * Plain text goes in plain.
 */
const PLAIN_TEXT_EXTENSIONS = /\.(txt|md|markdown|csv|tsv|json|ya?ml|log|rst)$/i;
const PLAIN_TEXT_MIME = /^text\/|application\/(json|x-ndjson|yaml|x-yaml)/i;

/**
 * Reads a POST body into text, whichever of the three shapes it is.
 *
 * `multipart/form-data` means an upload; anything else is JSON carrying either
 * `text` or `url`.
 */
export async function extractKnowledgeSource(
  request: Request,
  env: { AI: Ai },
): Promise<ExtractedSource | ExtractionFailure> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    return extractFromUpload(request, env);
  }

  const body = await request
    .json<{ text?: string; url?: string; title?: string }>()
    .catch(() => null);
  if (!body) {
    return { ok: false, error: "Expected a JSON body or a file upload.", status: 400 };
  }
  if (body.url) {
    return extractFromUrl(body.url, body.title, env);
  }
  if (typeof body.text === "string") {
    return {
      ok: true,
      text: body.text,
      title: body.title,
      sourceKind: "text",
      sourceRef: null,
    };
  }
  return { ok: false, error: "Send `text`, `url`, or a file upload.", status: 400 };
}

async function extractFromUpload(
  request: Request,
  env: { AI: Ai },
): Promise<ExtractedSource | ExtractionFailure> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return { ok: false, error: "That upload could not be read.", status: 400 };
  }
  const file = form.get("file");
  const title = form.get("title");
  if (!(file instanceof File)) {
    return { ok: false, error: "No file was attached.", status: 400 };
  }
  if (file.size > MAX_SOURCE_BYTES) {
    return {
      ok: false,
      error: `That file is ${Math.round(file.size / 1024 / 1024)} MB; the limit is ${MAX_SOURCE_BYTES / 1024 / 1024} MB.`,
      status: 413,
    };
  }
  const name = file.name || "upload";
  if (PLAIN_TEXT_EXTENSIONS.test(name) || PLAIN_TEXT_MIME.test(file.type)) {
    return {
      ok: true,
      text: await file.text(),
      title: typeof title === "string" && title ? title : name,
      sourceKind: "file",
      sourceRef: name,
    };
  }
  // PDF, docx, xlsx, images, html - Workers AI's own document conversion,
  // used instead of a parser per format. The alternative was pulling a PDF
  // library into a Worker bundle for the one format builders will actually
  // upload most, and then another for docx.
  const converted = await env.AI.toMarkdown({ name, blob: file });
  if (converted.format === "error") {
    return {
      ok: false,
      error: `That file could not be converted: ${converted.error}`,
      status: 400,
    };
  }
  return {
    ok: true,
    text: converted.data,
    title: typeof title === "string" && title ? title : name,
    sourceKind: "file",
    sourceRef: name,
  };
}

async function extractFromUrl(
  rawUrl: string,
  title: string | undefined,
  env: { AI: Ai },
): Promise<ExtractedSource | ExtractionFailure> {
  // The same check the custom-MCP and custom-LLM-endpoint paths use, and it
  // carries the same caveat its own header spells out: it inspects the URL as
  // written and never resolves the hostname, which is acceptable here for the
  // same reason - a Worker's fetch egresses to the public internet, with no
  // private network behind it to reach. If this Worker ever gains a Tunnel or
  // a private-network binding, that reasoning expires everywhere at once.
  const unsafe = rejectUnsafeVendorUrl(rawUrl);
  if (unsafe) {
    return { ok: false, error: `That URL ${unsafe}.`, status: 400 };
  }

  let res: Response;
  try {
    res = await fetch(rawUrl, {
      // A real UA rather than the Workers default: a large share of
      // documentation sites answer an unknown agent with a challenge page,
      // and a challenge page ingested as knowledge is worse than an error -
      // it is a document that exists, has a title, and answers nothing.
      headers: { "user-agent": "Mozilla/5.0 (compatible; StrandedBot/1.0; +https://stranded.page)" },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    return {
      ok: false,
      error: `Could not fetch that URL: ${error instanceof Error ? error.message : "unknown error"}`,
      status: 502,
    };
  }
  if (!res.ok) {
    return { ok: false, error: `That URL returned ${res.status}.`, status: 502 };
  }

  // Checked before reading the body where the server declares it, and again
  // after: `content-length` is absent on a chunked response, so it bounds the
  // honest case only and the post-read check is what actually holds.
  const declared = Number(res.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_SOURCE_BYTES) {
    return { ok: false, error: "That page is too large to ingest.", status: 413 };
  }
  const buffer = await res.arrayBuffer();
  if (buffer.byteLength > MAX_SOURCE_BYTES) {
    return { ok: false, error: "That page is too large to ingest.", status: 413 };
  }

  const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (PLAIN_TEXT_MIME.test(mime) && !/html/i.test(mime)) {
    return {
      ok: true,
      text: new TextDecoder().decode(buffer),
      title,
      sourceKind: "url",
      sourceRef: rawUrl,
    };
  }
  // HTML, PDF and everything else go through the same converter as an upload,
  // which is what strips navigation and boilerplate out of a web page - the
  // part that would otherwise dominate the embeddings of every chunk.
  const converted = await env.AI.toMarkdown({
    name: fileNameForUrl(rawUrl, mime),
    blob: new Blob([buffer], { type: mime || "text/html" }),
  });
  if (converted.format === "error") {
    return {
      ok: false,
      error: `That page could not be converted: ${converted.error}`,
      status: 400,
    };
  }
  return { ok: true, text: converted.data, title, sourceKind: "url", sourceRef: rawUrl };
}

/**
 * The converter dispatches on the file extension, so a URL has to be given a
 * plausible filename. A path ending in `.pdf` keeps it; everything else is
 * treated as the HTML it almost always is.
 */
export function fileNameForUrl(rawUrl: string, mime: string): string {
  let pathname = "";
  try {
    pathname = new URL(rawUrl).pathname;
  } catch {
    // Unreachable in practice - rejectUnsafeVendorUrl parsed this already -
    // but this function is exported and tested on its own.
  }
  const match = pathname.match(/\.([a-z0-9]{1,5})$/i);
  if (match) return `page.${match[1].toLowerCase()}`;
  if (/pdf/i.test(mime)) return "page.pdf";
  return "page.html";
}
