import type { PublicListing } from "./listings";

// THE WORDS A SHARED LISTING LINK UNFURLS WITH (25 Sep 2026).
//
// X's card validator wants a title of 30-60 characters and a description of
// 55-200. A builder's own summary is often one short line ("Monitors GitHub
// repositories for changes.", 41), so the listing alone came out too short on
// both. These pad it with facts the listing already holds - category, what it
// connects to, the live price, who runs it - never with invented copy.

// WHAT EVERY OTHER LINK UNFURLS WITH (26 Sep 2026). The landing's own words
// (KB Part 3), so a shared stranded.page link and the page it opens say the
// same thing. They said "the harness for vertical AI agents" and "keep 100% of
// the revenue" for a week after the page stopped.
export const SITE_SHARE_TITLE = "Stranded — monetize your AI agent";
export const SITE_SHARE_DESCRIPTION =
  "You build the agent and share one link. Every customer signs in, pays you on your own " +
  "checkout and gets a private copy of it. We run all of that.";
/** Bump the version whenever `npm run og` redraws the card: X, Slack,
 *  LinkedIn and Facebook cache an image by its URL, query string included.
 *  `.2` because production served the OLD file under the first 2026-09-26 URL
 *  (Workers Assets ignores the query), so anything that unfurled it holds that. */
export const SITE_SHARE_IMAGE = {
  url: "/og.png?v=2026-09-26.2",
  width: 1200,
  height: 630,
  alt: "Monetize your AI agent. You build the agent and share one link; every customer signs in, pays you and gets a private copy of it.",
};

type ShareListing = Pick<
  PublicListing,
  "displayName" | "operatorName" | "category" | "summary" | "purpose" | "disclosure"
>;

/** Cut to a whole word at or under `max` characters, with an ellipsis only
 *  when something was removed. */
export function clampWords(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  const kept = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${kept.replace(/[\s,.;:-]+$/, "")}…`;
}

/** The services the agent reaches, by name, for "Works with ...". */
export function connectionLabels(listing: Pick<PublicListing, "disclosure">): string[] {
  return [...new Set((listing.disclosure?.connections ?? []).map((c) => c.label))];
}

function sentence(text: string): string {
  const trimmed = text.trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function list(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "Github Monitor — Engineering agent by General", at most 70 characters. */
export function shareTitle(listing: ShareListing): string {
  const kind = listing.category ? `${listing.category} agent` : "AI agent";
  return clampWords(`${listing.displayName} — ${kind} by ${listing.operatorName}`, 70);
}

/** The builder's own line first, then the facts, at most 200 characters. */
export function shareDescription(listing: ShareListing, priceLabel: string | null): string {
  const lead = listing.summary ?? listing.purpose;
  const connections = connectionLabels(listing).slice(0, 3);
  // planFromLabel says "Free", "$30/mo" or "From $9/mo".
  const price = !priceLabel
    ? null
    : priceLabel === "Free"
      ? "Free to use."
      : `Plans ${priceLabel.startsWith("From ") ? priceLabel.toLowerCase() : `from ${priceLabel}`}.`;
  const parts = [
    lead ? sentence(clampWords(lead, 120)) : null,
    connections.length > 0 ? `Works with ${list(connections)}.` : null,
    price,
    `Run by ${listing.operatorName} on Stranded - sign in and use it from your own dashboard.`,
  ].filter((part): part is string => Boolean(part));
  return clampWords(parts.join(" "), 200);
}
