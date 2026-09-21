import { describe, expect, it } from "vitest";
import { previewOf, slugify } from "./blog";

describe("slugify", () => {
  it("makes a plain title into a plain slug", () => {
    expect(slugify("Why we do not take a cut")).toBe("why-we-do-not-take-a-cut");
  });

  it("folds accents rather than dropping the letter", () => {
    expect(slugify("Café notes")).toBe("cafe-notes");
  });

  it("collapses punctuation and never leaves a trailing hyphen", () => {
    expect(slugify("  What is a *run*, exactly?  ")).toBe("what-is-a-run-exactly");
  });

  it("caps length without ending on a hyphen", () => {
    const slug = slugify("word ".repeat(40));
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith("-")).toBe(false);
  });

  it("is empty for a title with nothing sluggable in it", () => {
    expect(slugify("!!! ???")).toBe("");
  });
});

describe("previewOf", () => {
  it("strips heading and emphasis punctuation", () => {
    expect(previewOf("# Title\n\nSome **bold** text.")).toBe("Title Some bold text.");
  });

  it("keeps a link's words and drops its target", () => {
    expect(previewOf("See [the docs](https://example.com/docs) now.")).toBe(
      "See the docs now.",
    );
  });

  it("drops fenced code entirely", () => {
    expect(previewOf("Before\n\n```js\nconst x = 1;\n```\n\nAfter")).toBe("Before After");
  });

  it("truncates on a word boundary with an ellipsis", () => {
    const out = previewOf("alpha bravo charlie delta echo foxtrot", 20);
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(21);
    expect(out).toBe("alpha bravo charlie…");
  });

  it("leaves a short body alone", () => {
    expect(previewOf("Short enough.")).toBe("Short enough.");
  });
});
