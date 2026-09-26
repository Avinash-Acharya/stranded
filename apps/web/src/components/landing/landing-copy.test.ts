import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// WHAT THE LANDING PAGE IS NOT ALLOWED TO SAY (22 Sep 2026).
//
// Three of these sections went on selling team memory for a week after the
// product stopped keeping it, and one of them went on doing it for a day
// after the MCP endpoint they were describing had already been changed. None
// of it broke anything, nothing failed, and nobody would have noticed until a
// builder connected their editor and looked for the tool the page promised.
//
// Copy cannot be type-checked, so it gets the idiom this repo already uses
// for values a compiler cannot see - a source scan, the same shape as
// `web-links.test.ts` and `retired-routes.test.ts`.
//
// COMMENTS ARE STRIPPED FIRST, and that is the whole reason this works: every
// one of these files now carries a comment explaining what the phrase used to
// be and why it went, and a scan that could not tell the two apart would
// force the explanations out of the code as the price of the test.

const DIR = __dirname;

/** Every section, with `//` lines and `/* *​/` blocks removed, so what is
 *  left is the text the page actually renders plus its markup. */
const RENDERED: [string, string][] = readdirSync(DIR)
  .filter((f) => f.endsWith(".tsx"))
  .map((f) => {
    const source = readFileSync(path.join(DIR, f), "utf8");
    const stripped = source
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");
    return [f, stripped] as [string, string];
  });

/** A phrase is banned everywhere, or it is not banned. Naming the file it
 *  turns up in is what makes the failure actionable. */
function findingsFor(pattern: RegExp): string[] {
  return RENDERED.filter(([, text]) => pattern.test(text)).map(([file]) => file);
}

describe("the landing page after the pivot", () => {
  it("never offers the team's shared memory", () => {
    // `/memory` came off the sidebar when the app was rebuilt around one
    // agent at a time, and the per-agent knowledge base replaced it. A page
    // that still sells it is selling something a visitor cannot then find.
    expect(findingsFor(/team'?s? memory|shared with the team|shared memory/i)).toEqual([]);
  });

  it("never promises the builder customers - they bring their own", () => {
    // Not a marketplace (owner, 25 Sep 2026): the pitch is print-on-demand,
    // where the builder's own audience is the distribution. A line saying we
    // find or send them customers is a promise the product does not keep.
    expect(
      findingsFor(/we (?:find|bring|send) (?:you )?(?:customers|users|buyers)|get discovered|built-in audience/i),
    ).toEqual([]);
  });

  it("never links to a section that is no longer on the page", () => {
    // The capability grid was removed with its `#features` anchor. A nav row
    // pointing at a missing id scrolls nowhere and reports nothing.
    expect(findingsFor(/#features/)).toEqual([]);
  });

  it("names our price from lib/pricing and never the runs allowance", () => {
    // Owner, 26 Sep 2026: the included runs are for the builder's bill and
    // the pricing tab (where a tier is capped at them), not for this page.
    // The one number this page does name is imported, so changing the price
    // changes the page.
    const pricing = RENDERED.find(([f]) => f === "PricingSection.tsx");
    expect(pricing).toBeDefined();
    expect(pricing![1]).toMatch(/PRICE_PER_ACTIVE_END_USER_CENTS/);
    expect(findingsFor(/INCLUDED_RUNS_PER_MONTH|runs a month|10,000/)).toEqual([]);
  });

  it("never says 100% without our fee beside it", () => {
    // "We say 100% revenue but say we take $2" (owner, 26 Sep 2026). Said
    // apart they read as a contradiction, so a section that claims the
    // whole payment must also say what we bill, and from where.
    for (const [file, text] of RENDERED.filter(([, t]) => /(?<!% )100%(?= of|")/.test(t))) {
      expect(`${file}: ${/PRICE_PER_ACTIVE_END_USER_CENTS/.test(text)}`).toBe(`${file}: true`);
    }
  });

  it("hangs every step of the story off the one shared step", () => {
    // Two hand-rolled spellings of a section head, with different margins
    // and breakpoints, is what "consistent" meant before. The rule is only
    // real if a new step cannot quietly add a second.
    const steps = RENDERED.filter(([f]) => /^(Customers|Build|Byo|Pricing)Section\.tsx$/.test(f));
    expect(steps).toHaveLength(4);
    for (const [file, text] of steps) {
      expect(`${file}: ${text.includes("<StoryStep")}`).toBe(`${file}: true`);
    }
  });

  it("opens and closes on the same three faces", () => {
    // The hero's row and the CTA's row are one mark shown twice. If they
    // drift the page opens and closes on two different products.
    const shapes = (text: string) => text.match(/SHAPE_TRAIT\.[a-z]+/g) ?? [];
    const hero = RENDERED.find(([f]) => f === "HeroSection.tsx")![1];
    const cta = RENDERED.find(([f]) => f === "CtaSection.tsx")![1];
    expect(shapes(hero)).toEqual(["SHAPE_TRAIT.triangle", "SHAPE_TRAIT.boxy", "SHAPE_TRAIT.round"]);
    expect(shapes(cta)).toEqual(shapes(hero));
  });
});
