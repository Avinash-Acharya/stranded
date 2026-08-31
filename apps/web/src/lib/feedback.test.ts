import { describe, expect, it } from "vitest";
import {
  BODY_MAX,
  TITLE_MAX,
  feedbackUrl,
  isFeedbackHost,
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

describe("isFeedbackHost", () => {
  it("matches the board's host, with or without a port", () => {
    expect(isFeedbackHost("feedback.stranded.page")).toBe(true);
    expect(isFeedbackHost("FEEDBACK.stranded.page:8788")).toBe(true);
  });

  it("does not match the app itself, or a host merely containing the word", () => {
    // "notfeedback.stranded.page" and "stranded.page/feedback" must both stay
    // on the app - only the first label decides.
    expect(isFeedbackHost("stranded.page")).toBe(false);
    expect(isFeedbackHost("notfeedback.stranded.page")).toBe(false);
    expect(isFeedbackHost("app.feedback.example")).toBe(false);
    expect(isFeedbackHost(null)).toBe(false);
  });
});
