import type { ToolSet } from "ai";
import { isEgressAllowed } from "./egress";

/**
 * MAY THIS AGENT LOOK AT THE WEB, AND HOW HARD (18 Sep 2026)?
 *
 * Tier 2 of the pivot doc's capability roadmap (§9), and the reason it is
 * worth having is stated there: browser access "is often more valuable than
 * code execution for vertical work". A contract-review agent that cannot open
 * the supplier's terms page is doing the job with one hand.
 *
 * A LADDER, NOT TWO SWITCHES, and that is the design decision this file
 * exists to hold.
 *
 *   off    nothing. The default, and the default for every agent that
 *          existed before this column did.
 *   read   the stateless Quick Actions: fetch a page as markdown, pull
 *          named fields out of it, list its links, screenshot it. One
 *          request, one answer, no browser left running.
 *   drive  the above, plus `browser_execute`: the model writes TypeScript
 *          against a real Chrome over CDP - click, type, wait, navigate a
 *          flow, sign in to something. Holds a browser session open.
 *
 * Two independent booleans would make "drive but cannot read a page"
 * representable, and that is not a product anybody would sell. A ladder is
 * also what the pricing wants: the builder picks a rung, and the rungs cost
 * us very different amounts (below), so they can be sold for different
 * amounts.
 *
 * WHY THE TWO RUNGS ARE PRICED APART, in Cloudflare's own numbers (read off
 * the Browser Rendering pricing page on 18 Sep 2026, not recalled):
 *
 *   Both rungs bill BROWSER HOURS: 10/month included, then $0.09/hour. At a
 *   ~5-second page read that is ~7,000 free reads a month and about 1/80th
 *   of a cent each after. Effectively free.
 *
 *   Only `drive` bills CONCURRENCY: 10 concurrent browsers included, then
 *   $2.00/month per additional browser, averaged over the month. Quick
 *   Actions are explicitly exempt. So the scarce resource is not time, it is
 *   how many sessions are open AT ONCE - which is a property of how many
 *   customers happen to be browsing in the same minute, and therefore
 *   something no single agent can be trusted to bound on its own.
 *
 * AND THIS IS THE FIRST CAPABILITY WHOSE COST IS OURS. Every expensive thing
 * this product does until now - a turn, a schedule, a sub-agent - spends the
 * BUILDER's model key. A browser hour spends Stranded's Cloudflare bill. That
 * inverts the usual argument about ceilings: the reason for a limit here is
 * not that a runaway loop would embarrass us in front of the builder, it is
 * that it would arrive on our own invoice. Hence `browserDailyCeiling`, and
 * hence it lives in Durable Object SQLite rather than an edge `ratelimits`
 * binding - CLAUDE.md: those are best-effort and must never be what protects
 * spend.
 */
export type BrowserAccess = "off" | "read" | "drive";

/** The three rungs, in order. Exported because the write path validates
 *  against it: the column is TEXT, so an unrecognised value would read back
 *  as "off" forever - safe, but silent, and a builder who pressed a button
 *  and got nothing deserves the error instead. */
export const BROWSER_ACCESS_LEVELS: readonly BrowserAccess[] = ["off", "read", "drive"];

const LEVELS = BROWSER_ACCESS_LEVELS;

/**
 * Read the grant off a profile row, defaulting closed.
 *
 * Deliberately tolerant of a value that is not one of the three: the column
 * is TEXT, and an unrecognised string has to mean "off" rather than throw.
 * A row written by a future version of this code that adds a fourth rung
 * must degrade to no browser at all on an older deploy, never to the most
 * powerful rung it happens to recognise.
 */
export function browserAccessFromRow(
  row: { browser_access?: string | null } | null,
): BrowserAccess {
  const raw = row?.browser_access;
  return LEVELS.includes(raw as BrowserAccess) ? (raw as BrowserAccess) : "off";
}

/** Is `have` at least `want` on the ladder? */
export function browserAccessAtLeast(have: BrowserAccess, want: BrowserAccess): boolean {
  return LEVELS.indexOf(have) >= LEVELS.indexOf(want);
}

/**
 * The Quick Action tools we expose, named explicitly rather than taking the
 * SDK's default set.
 *
 * `content` is left out on purpose - it returns raw HTML, which is enormous
 * and almost never what a model wants; the SDK's own default omits it for
 * the same reason and we are agreeing with that in writing rather than
 * inheriting it silently. `markdown`, `extract`, `links` and `scrape` are
 * the four that answer "what does this page say".
 */
export const QUICK_ACTION_TOOLS = ["markdown", "extract", "links", "scrape"] as const;

/**
 * How many browser calls one TEAM may make per day, per rung.
 *
 * PLACEHOLDERS, NOT MEASURED NUMBERS - the same honest gap
 * `INSTANCE_CREATIONS_PER_DAY` and `TEAM_WEBHOOK_FIRES_PER_HOUR` already
 * carry, and for the same reason: there is no production traffic to size
 * them against yet.
 *
 * They are not the same number, because the two rungs do not cost the same.
 * 500 page reads is roughly 40 minutes of browser time - a comfortable
 * fraction of the whole account's 10 free hours, for one team, in one day.
 * 50 driven sessions is deliberately much tighter: a session holds one of
 * the ten concurrent browsers the whole account gets, and ten teams driving
 * at once is the ceiling for the entire platform, not for any of them.
 */
export const BROWSER_READS_PER_DAY = 2000;
export const BROWSER_DRIVES_PER_DAY = 100;

/**
 * ONE CUSTOMER'S SHARE of the team's day (23 Sep 2026): a tenth of each.
 * Raised with the team ceilings above, which at 500/50 let one customer spend
 * the whole team's browsing for the day and leave every other customer with
 * none. Counted on the customer's own instance, before the team counter.
 */
export const END_USER_BROWSER_SHARE_DIVISOR = 10;

export function browserDailyCeiling(kind: "read" | "drive"): number {
  return kind === "read" ? BROWSER_READS_PER_DAY : BROWSER_DRIVES_PER_DAY;
}

/**
 * Wrap a browser tool set so every call passes a per-team ceiling first.
 *
 * REFUSAL IS A TOOL RESULT, NOT A THROW-AND-DIE. The model is told, in words,
 * that the day's browsing is spent - which it can relay to the person waiting
 * - and the turn carries on and can still answer from what it already knows.
 * A thrown error would end the step and, on a scheduled run, the whole run,
 * for a limit that is ours rather than anything the builder did wrong.
 *
 * Counted BEFORE the call, never after. A browser hour is spent by starting,
 * so a ceiling that only counts completed calls is one a timing-out page
 * walks straight through.
 */
export function withBrowserCeiling(
  tools: ToolSet,
  kind: "read" | "drive",
  take: () => Promise<boolean>,
): ToolSet {
  const wrapped: ToolSet = {};
  for (const [name, definition] of Object.entries(tools)) {
    const original = definition.execute;
    if (typeof original !== "function") {
      wrapped[name] = definition;
      continue;
    }
    wrapped[name] = {
      ...definition,
      execute: async (input: never, options: never) => {
        const allowed = await take();
        if (!allowed) {
          return {
            error: "browser_limit_reached",
            message:
              kind === "read"
                ? `This agent has used its page reads for today (${BROWSER_READS_PER_DAY}). Answer from what you already have, and say that you could not open anything new.`
                : `This agent has used its browser sessions for today (${BROWSER_DRIVES_PER_DAY}). Answer from what you already have, and say that you could not drive a browser.`,
          };
        }
        return original(input, options);
      },
    } as typeof definition;
  }
  return wrapped;
}

/**
 * Refuse a page the builder has not declared (21 Sep 2026).
 *
 * WRAPS THE READ RUNG ONLY. The quick actions take a `url` argument, which is
 * a thing that can be checked; `browser_execute` takes TypeScript, and a
 * navigation inside code we do not parse cannot be. See egress.ts - the list
 * is enforced where it can be, `drive` is honest about being unrestricted,
 * and the agent's listing says which applies.
 *
 * AN EMPTY LIST IS A NO-OP, so this costs nothing for every agent that has
 * not opted in, and applying the wrapper unconditionally is cheaper to reason
 * about than deciding whether to apply it.
 *
 * REFUSES AS A TOOL RESULT, not as a throw. A thrown error becomes a failed
 * tool call, marks the connection suspect and reads to the model as "broken";
 * a returned refusal tells it the truth - this page is not one this agent may
 * open - which it can say to the person who asked.
 */
export function withEgressAllowlist(tools: ToolSet, hosts: string[]): ToolSet {
  if (hosts.length === 0) return tools;
  const wrapped: ToolSet = {};
  for (const [name, definition] of Object.entries(tools)) {
    const original = definition.execute;
    if (typeof original !== "function") {
      wrapped[name] = definition;
      continue;
    }
    wrapped[name] = {
      ...definition,
      execute: async (input: never, options: never) => {
        const target = (input as { url?: unknown } | null)?.url;
        // No URL means inline HTML, which the SDK also accepts and which
        // reaches nothing. Nothing to allow or refuse.
        if (typeof target === "string" && !isEgressAllowed(target, hosts)) {
          return {
            error: "host_not_allowed",
            message:
              `This agent may only open pages on: ${hosts.join(", ")}. ` +
              "Say that you could not open that address, and do not try another way to reach it.",
          };
        }
        return original(input, options);
      },
    } as typeof definition;
  }
  return wrapped;
}

// THE SDK WIRING IS NOT IN THIS FILE, ON PURPOSE. `browserToolsFor` lives in
// browser-tools.ts because importing `agents/browser/ai` pulls in
// `cloudflare:` module specifiers, which the plain-node test runner cannot
// resolve - so anything importing it is untestable outside workerd. The
// ladder, the ceilings and the refusal wrapper are the parts worth testing,
// and they are all here. Same split, and the same reason, as agent-config.ts
// staying DO-free.

