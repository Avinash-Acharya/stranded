import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The agent writes the fence around a customer's document and the chat reads
// it back to show a file name instead. Two apps, one string: read as text,
// the way pricing-parity.test.ts does, so a reworded marker fails here rather
// than putting the whole fence back in the customer's own bubble.
const fence = readFileSync(new URL("../../../../agent/src/document-upload.ts", import.meta.url), "utf8");
const chat = readFileSync(new URL("./agent-chat.tsx", import.meta.url), "utf8");

describe("the document fence, as both apps spell it", () => {
  it("the chat's pattern matches what the agent writes", () => {
    const source = /const DOCUMENT_FENCE = \/(.+)\/;/.exec(chat)?.[1];
    expect(source).toBeDefined();
    const opening = /`(--- BEGIN ATTACHED DOCUMENT: \$\{name\} [^`]*)`/.exec(fence)?.[1];
    expect(opening).toBeDefined();
    const match = new RegExp(source!).exec(opening!.replace("${name}", "receipt (1).txt"));
    expect(match?.[1]).toBe("receipt (1).txt");
  });
});
