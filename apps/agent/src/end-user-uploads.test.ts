import { describe, expect, it } from "vitest";
import {
  UPLOAD_ACCEPT_MEDIA_TYPES,
  UPLOAD_MAX_ENCODED_BYTES,
  isAllowedUploadMediaType,
  stripEndUserMedia,
} from "./end-user-uploads";

const text = (t: string) => ({ type: "text", text: t });
const image = { type: "image", image: "data:image/png;base64,AAAA" };

describe("stripEndUserMedia", () => {
  it("leaves a conversation with no media completely alone", () => {
    // Identity by REFERENCE, not by value: the caller passes `undefined` to
    // Think when nothing changed, so Think's own message assembly is
    // untouched on the overwhelming majority of turns.
    const messages = [
      { role: "user", content: [text("hello")] },
      { role: "assistant", content: [text("hi")] },
    ];
    const result = stripEndUserMedia(messages);
    expect(result.removed).toBe(0);
    expect(result.messages).toBe(messages);
  });

  it("drops an image from a user message and keeps the words", () => {
    const result = stripEndUserMedia([
      { role: "user", content: [image, text("what is this?")] },
    ]);
    expect(result.removed).toBe(1);
    expect(result.messages[0]!.content).toEqual([text("what is this?")]);
  });

  it("answers the question rather than failing the turn", () => {
    // The whole reason this strips instead of refusing: the person also
    // typed something, and the only routes into this state are a
    // hand-written frame or a grant revoked mid-conversation. Neither is
    // worth throwing their question away over.
    const result = stripEndUserMedia([{ role: "user", content: [image, text("summarise")] }]);
    expect(result.messages[0]!.content).toContainEqual(text("summarise"));
  });

  it("leaves an empty text part behind rather than a contentless message", () => {
    // Not every provider accepts a message with no content at all.
    const result = stripEndUserMedia([{ role: "user", content: [image] }]);
    expect(result.messages[0]!.content).toEqual([{ type: "text", text: "" }]);
  });

  it("never rewrites an assistant message", () => {
    // Those parts are the agent's own output, not something a customer
    // uploaded. The grant has nothing to say about them and rewriting them
    // would corrupt a transcript.
    const messages = [{ role: "assistant", content: [image, text("here you go")] }];
    const result = stripEndUserMedia(messages);
    expect(result.removed).toBe(0);
    expect(result.messages).toBe(messages);
  });

  it("never rewrites a tool message", () => {
    const messages = [
      { role: "tool", content: [{ type: "tool-result", toolCallId: "1", output: {} }] },
    ];
    expect(stripEndUserMedia(messages).removed).toBe(0);
  });

  it("leaves a plain-string user message untouched", () => {
    const messages = [{ role: "user", content: "just words" }];
    expect(stripEndUserMedia(messages).messages).toBe(messages);
  });

  it("drops a part kind nobody has invented yet", () => {
    // The allowlist is the point. A denylist of ("image", "file") is one
    // provider release away from letting "audio" through to a model the
    // builder never agreed to pay for.
    const result = stripEndUserMedia([
      { role: "user", content: [{ type: "audio", data: "..." }, text("listen")] },
    ]);
    expect(result.removed).toBe(1);
    expect(result.messages[0]!.content).toEqual([text("listen")]);
  });

  it("drops a part with no type at all", () => {
    const result = stripEndUserMedia([{ role: "user", content: [{ data: "..." }, text("hi")] }]);
    expect(result.removed).toBe(1);
  });

  it("counts every dropped part across every user message", () => {
    const result = stripEndUserMedia([
      { role: "user", content: [image, image, text("a")] },
      { role: "assistant", content: [text("b")] },
      { role: "user", content: [image, text("c")] },
    ]);
    expect(result.removed).toBe(3);
  });

  it("does not mutate the messages it was given", () => {
    const original = { role: "user", content: [image, text("hi")] };
    stripEndUserMedia([original]);
    expect(original.content).toHaveLength(2);
  });
});

describe("upload limits", () => {
  it("stays well under a Durable Object's 1 MiB WebSocket frame", () => {
    // An image travels inline as a data URL inside the chat request frame.
    // Over the cap the socket does not fail politely - it closes. The
    // headroom is for the message text and the JSON envelope.
    expect(UPLOAD_MAX_ENCODED_BYTES).toBeLessThan(1024 * 1024);
  });

  it("offers images and nothing else", () => {
    // A PDF or a spreadsheet is a knowledge problem: it belongs in the
    // builder's ingest path, chunked and retrievable, not pasted whole into
    // one turn's context and lost from the next.
    for (const type of UPLOAD_ACCEPT_MEDIA_TYPES) {
      expect(type.startsWith("image/")).toBe(true);
    }
    expect(isAllowedUploadMediaType("application/pdf")).toBe(false);
    expect(isAllowedUploadMediaType("image/png")).toBe(true);
    expect(isAllowedUploadMediaType("image/svg+xml")).toBe(false);
  });
});
