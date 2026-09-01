import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BOARD_SUBDOMAIN_APP_HOST,
  BODY_MAX,
  TITLE_MAX,
  feedbackUrl,
  parseKindFilter,
  parseSort,
  parseVoteValue,
  resolveVote,
  validateNewPost,
} from "./feedback";

describe("validateNewPost", () => {
  it("accepts a bug with no body - a one-liner is a real report", () => {
    const result = validateNewPost({ kind: "bug", title: "Copy button does nothing on Safari" });
    expect(result).toEqual({
      ok: true,
      post: { kind: "bug", title: "Copy button does nothing on Safari", body: "" },
    });
  });

  it("trims, so whitespace can't stand in for a title", () => {
    expect(validateNewPost({ kind: "feature", title: "   ", body: "x" }).ok).toBe(false);
    const result = validateNewPost({ kind: "feature", title: "  Dark mode  ", body: "  please  " });
    expect(result.ok && result.post).toEqual({ kind: "feature", title: "Dark mode", body: "please" });
  });

  it("rejects a kind outside the two the board has", () => {
    for (const kind of ["question", "BUG", "", null, 3]) {
      expect(validateNewPost({ kind, title: "t" }).ok).toBe(false);
    }
  });

  it("bounds title and body", () => {
    expect(validateNewPost({ kind: "bug", title: "a".repeat(TITLE_MAX) }).ok).toBe(true);
    expect(validateNewPost({ kind: "bug", title: "a".repeat(TITLE_MAX + 1) }).ok).toBe(false);
    expect(validateNewPost({ kind: "bug", title: "t", body: "b".repeat(BODY_MAX + 1) }).ok).toBe(false);
  });

  it("rejects a non-string body rather than coercing it", () => {
    expect(validateNewPost({ kind: "bug", title: "t", body: { toString: 1 } }).ok).toBe(false);
  });
});

describe("resolveVote", () => {
  it("records a first vote", () => {
    expect(resolveVote(null, 1)).toEqual({ kind: "insert", value: 1 });
    expect(resolveVote(null, -1)).toEqual({ kind: "insert", value: -1 });
  });

  it("withdraws when you click the way you already voted", () => {
    expect(resolveVote(1, 1)).toEqual({ kind: "delete" });
    expect(resolveVote(-1, -1)).toEqual({ kind: "delete" });
  });

  it("flips rather than adding a second ballot", () => {
    // The unique index would reject a second row anyway; this is what keeps
    // that from surfacing as a constraint error instead of a changed vote.
    expect(resolveVote(1, -1)).toEqual({ kind: "update", value: -1 });
    expect(resolveVote(-1, 1)).toEqual({ kind: "update", value: 1 });
  });
});

describe("parseVoteValue", () => {
  it("accepts the shapes a client actually sends", () => {
    expect(parseVoteValue(1)).toBe(1);
    expect(parseVoteValue("up")).toBe(1);
    expect(parseVoteValue(-1)).toBe(-1);
    expect(parseVoteValue("down")).toBe(-1);
  });

  it("refuses anything that would let one click count more than once", () => {
    for (const bad of [0, 2, -5, "5", "", null, undefined, true, {}]) {
      expect(parseVoteValue(bad)).toBeNull();
    }
  });
});

describe("query parsing", () => {
  it("defaults to top, and never trusts an arbitrary sort string", () => {
    expect(parseSort(null)).toBe("top");
    expect(parseSort("new")).toBe("new");
    expect(parseSort("created_at; drop table")).toBe("top");
  });

  it("treats an unknown kind filter as no filter", () => {
    expect(parseKindFilter("bug")).toBe("bug");
    expect(parseKindFilter("anything")).toBeNull();
    expect(parseKindFilter(null)).toBeNull();
  });
});

describe("feedbackUrl", () => {
  it("is a subdomain of the app, not a path on it", () => {
    expect(feedbackUrl("https://stranded.page")).toBe("https://feedback.stranded.page");
  });

  it("serves the board inline on every host that has no board subdomain", () => {
    // The regression: `feedback.` was prefixed onto whatever host it was
    // handed, so preview produced feedback.preview.stranded.page - a hostname
    // with no DNS record, reached from the nav link as DNS_PROBE_POSSIBLE.
    expect(feedbackUrl("https://preview.stranded.page")).toBe("/feedback");
    expect(feedbackUrl("https://stranded-app.stranded.workers.dev")).toBe("/feedback");
    expect(feedbackUrl("https://stranded-web.stranded.workers.dev")).toBe("/feedback");
  });

  it("keeps working under next dev, where no such subdomain exists", () => {
    // Without this the board would be unreachable locally, which is how a
    // feature ships untested.
    expect(feedbackUrl("http://localhost:3000")).toBe("/feedback");
    expect(feedbackUrl("http://127.0.0.1:3000")).toBe("/feedback");
  });

  it("falls back rather than throwing on a malformed base URL", () => {
    expect(feedbackUrl("not a url")).toBe("/feedback");
  });
});

describe("board host invariant", () => {
  it("stays in sync with next.config.ts's routing rules", () => {
    // Two files encode one fact: exactly one host has a board subdomain.
    // next.config.ts compiles it into the route manifest (which host redirects
    // /feedback out, and which host serves the board at /); this module uses
    // it for the client-side nav link. When they disagreed, /feedback broke in
    // one direction on one host and nowhere else - twice, as ab2bcdf and
    // 3c3e615. A literal in two files is fine; a literal in two files that can
    // drift apart unnoticed is not.
    const config = readFileSync(new URL("../../next.config.ts", import.meta.url), "utf8");
    const declared = config.match(/const APP_HOST = "([^"]+)";/)?.[1];
    expect(declared).toBe(BOARD_SUBDOMAIN_APP_HOST);
  });
});
