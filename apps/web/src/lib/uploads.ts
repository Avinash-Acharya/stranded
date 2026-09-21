// WHAT HAPPENS TO A PHOTO BETWEEN THE FILE PICKER AND THE SOCKET
// (18 Sep 2026).
//
// Reported as "cant upload any media", which was true: the customer's
// composer was a single-line text input and the agent had never been sent a
// non-text part in its life.
//
// THE SHAPE OF THE PROBLEM. An attachment travels inline, as a data URL in a
// message part inside the `cf_agent_use_chat_request` frame, and a Durable
// Object WebSocket message is capped at 1 MiB. Base64 adds a third on top of
// the bytes. A phone photo is three to eight megabytes. So "send the file"
// is not an option that exists - something has to shrink it, and the only
// place with the picture in hand and no bill attached is the browser.
//
// That constraint turns out to be the right behaviour anyway. Every vision
// model downscales on its own side before it looks at anything; sending more
// than they keep is the BUILDER paying for pixels that get thrown away, on a
// key the person uploading does not own. So this resizes to the long edge
// the models actually use and re-encodes, and the cap is a backstop for the
// cases where even that is not enough.
//
// WHY NOT R2, which the agent Worker already has three buckets on: a stored
// object needs a URL the model provider can fetch, which means either a
// public bucket or signed URLs with an expiry that outlives a transcript -
// and a transcript is re-sent to the model on every later turn, so the link
// has to keep working for as long as the conversation does. Inline bytes
// have none of that, and Think already evicts oversized parts out of the
// hydration path on its own once they are old (MediaEvictionConfig, on by
// default). Revisit if attachments ever need to survive a share or a
// download.
//
// THESE NUMBERS ARE A HAND-MAINTAINED QUOTE of `end-user-uploads.ts` in the
// agent Worker, which is authoritative. The two apps deliberately share no
// code (CLAUDE.md), the same way `isLowBalance` and the 7-day retention
// sentence are duplicated - so if one of them moves, move the other.

/** Longest edge, in pixels, an image is resized down to. Above this is
 *  detail no vision model keeps. */
export const UPLOAD_MAX_EDGE_PX = 1568;

/** The biggest encoded image the composer will send, in bytes of the base64
 *  the data URL actually carries. Well under the 1 MiB frame cap, leaving
 *  room for the message text and the JSON envelope. */
export const UPLOAD_MAX_ENCODED_BYTES = 700 * 1024;

/** How many images may ride on one message. They all travel in a single
 *  frame, and each one is re-sent to the model on every later turn. */
export const UPLOAD_MAX_PER_MESSAGE = 4;

/** What the IMAGE path offers.
 *
 *  NOT GIF: a canvas re-encode keeps one frame, so accepting one would
 *  silently send a still of somebody's animation.
 *
 *  DOCUMENTS ARE NO LONGER EXCLUDED (21 Sep 2026), and the reasoning that
 *  excluded them was not wrong - it was about the wrong thing. It said a PDF
 *  "belongs in the builder's ingest path, chunked and retrievable, not pasted
 *  whole into one turn's context", which is still exactly right about a
 *  builder's reference material. It is not right about a customer handing
 *  their own invoice to an agent and asking one question about it: that
 *  document is not knowledge, it belongs to one conversation, and nobody
 *  wants it embedded into the operator's index forever.
 *
 *  What made it possible is that a document never travels as a file part at
 *  all - it is converted to text on the server before the turn, so the 1 MiB
 *  frame stops being the constraint. See DOCUMENT_ACCEPT below. */
export const UPLOAD_ACCEPT = "image/png,image/jpeg,image/webp";

/** The biggest DOCUMENT the composer will try to upload.
 *
 *  A HAND-MAINTAINED QUOTE of `DOCUMENT_MAX_BYTES` in the agent Worker's
 *  `document-upload.ts`, which is authoritative and re-checks the decoded
 *  bytes. Same arrangement, and the same warning, as the image numbers above:
 *  the two apps share no code, so if one of them moves, move the other. */
export const DOCUMENT_MAX_BYTES = 8 * 1024 * 1024;

/** What the document picker offers, as extensions.
 *
 *  Extensions rather than MIME types because a browser's idea of the type of
 *  a `.md` or a `.csv` varies by operating system, and an accept list that
 *  silently hides a file somebody can see in the folder is worse than one
 *  that lets it through to the server's own check. A quote of
 *  `DOCUMENT_EXTENSIONS` on the agent side. */
export const DOCUMENT_ACCEPT =
  ".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.json,.html,.htm,.rtf,.odt,.ods";

const DOCUMENT_EXTENSION_RE = /\.(pdf|docx?|xlsx?|csv|txt|md|json|html?|rtf|odt|ods)$/i;

/** Whether this is a document rather than an image - which is what decides
 *  which of the two entirely different paths a picked file takes. */
export function isDocumentFile(file: File): boolean {
  return DOCUMENT_EXTENSION_RE.test(file.name || "");
}

/** The file as base64, with no data-URL prefix.
 *
 *  FileReader rather than looping over a Uint8Array with `String.fromCharCode`:
 *  the loop blows the call stack somewhere around a megabyte, which is well
 *  inside the range of file this accepts. */
export async function fileToBase64(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(file);
  });
  const comma = dataUrl.indexOf(",");
  return comma === -1 ? "" : dataUrl.slice(comma + 1);
}

const ACCEPTED = new Set(["image/png", "image/jpeg", "image/webp"]);

/** The quality ladder, tried in order when the first encode comes out over
 *  the cap. Stops at 0.55: below that the artefacts are bad enough that a
 *  model reading text in a screenshot starts getting it wrong, which is worse
 *  than telling somebody the picture is too big. */
const QUALITY_LADDER = [0.85, 0.7, 0.55];

export type PreparedUpload = {
  /** `data:<mediaType>;base64,...` - what goes in the message part. */
  url: string;
  mediaType: string;
  filename: string;
  /** Bytes of the encoded image, for the "too big" check and the UI. */
  bytes: number;
  width: number;
  height: number;
};

/**
 * The scaled size for an image, preserving aspect ratio, never scaling UP.
 *
 * Pure and exported so it can be tested without a canvas - the encode below
 * cannot be, and this is the part with arithmetic in it.
 */
export function scaledSize(
  width: number,
  height: number,
  maxEdge = UPLOAD_MAX_EDGE_PX,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  // Already small enough. Returned unchanged rather than re-encoded at
  // "100%", which would still cost a generation loss for nothing.
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return {
    // `max(1, ...)` so a 4000x1 panorama does not come back zero pixels tall
    // and fail to encode at all.
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Bytes carried by a data URL's base64 payload, without decoding it. */
export function dataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  if (comma === -1) return 0;
  const b64 = dataUrl.slice(comma + 1);
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

export type PrepareFailure = { ok: false; error: string };
export type PrepareSuccess = { ok: true; upload: PreparedUpload };

/**
 * Turn a picked file into something that fits in a WebSocket frame.
 *
 * Browser-only: it needs `createImageBitmap` and a canvas. Every failure is
 * a plain sentence rather than a thrown error, because every one of them is
 * something the person who picked the file can act on.
 */
export async function prepareUpload(file: File): Promise<PrepareSuccess | PrepareFailure> {
  if (!ACCEPTED.has(file.type)) {
    return {
      ok: false,
      error: `${file.name || "That file"} is not an image this agent can read. PNG, JPEG and WebP work.`,
    };
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    // A file with an image extension and something else inside it, or a
    // format this browser cannot decode.
    return { ok: false, error: `${file.name || "That file"} could not be read as an image.` };
  }

  const { width, height } = scaledSize(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return { ok: false, error: "This browser could not resize the image." };
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  // PNG FIRST FOR A PNG, and it is not a formality: the common attachment in
  // a product like this is a screenshot, where JPEG's ringing around text is
  // exactly the artefact that makes a model misread a number. Lossless is
  // tried, and JPEG is the fallback for when lossless does not fit.
  const attempts: Array<{ type: string; quality?: number }> =
    file.type === "image/png"
      ? [{ type: "image/png" }, ...QUALITY_LADDER.map((q) => ({ type: "image/jpeg", quality: q }))]
      : QUALITY_LADDER.map((q) => ({ type: "image/jpeg", quality: q }));

  for (const attempt of attempts) {
    const url = canvas.toDataURL(attempt.type, attempt.quality);
    // A browser that cannot produce the requested type silently hands back
    // a PNG instead, so the media type is read off what came out rather than
    // off what was asked for - otherwise the part would claim to be a JPEG
    // the provider then fails to decode.
    const mediaType = url.slice(5, url.indexOf(";"));
    const bytes = dataUrlBytes(url);
    if (bytes <= UPLOAD_MAX_ENCODED_BYTES) {
      return {
        ok: true,
        upload: { url, mediaType, filename: file.name || "image", bytes, width, height },
      };
    }
  }

  return {
    ok: false,
    error: `${file.name || "That image"} is too detailed to send even after resizing. Try cropping it, or take a screenshot of the part that matters.`,
  };
}

/** Human size, for the chip under the composer. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
