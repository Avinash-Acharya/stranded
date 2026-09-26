/**
 * Renders the one social-preview card every page shares, to public/og.png.
 *
 * Run by hand (`npm run og -w apps/web`), not in the build. The card is a
 * static asset because that is what a crawler wants: Slack, iMessage,
 * WhatsApp, Discord and X all fetch it cold, with a short timeout and no
 * cookies, and several of them give up on a slow response and show nothing.
 * A committed PNG served by Workers Assets answers in one hop. Generating it
 * per request through `next/og` would put satori + a resvg WASM blob on the
 * Worker for an image that is byte-identical every time.
 *
 * It uses `next/og`'s own bundled satori/resvg rather than adding a
 * dependency - the same renderer Next would have used at runtime, just
 * invoked once here.
 *
 * **Why every link gets the same card, deliberately.** Per-page cards were
 * considered and rejected: every authenticated route is behind a login, so a
 * crawler that follows a shared /agents or /chat link sees the login page,
 * and a per-page card would promise content the reader cannot open. The
 * public surface is /, /privacy, /terms, /contact and /feedback - and for
 * those the product, not the page, is what someone pasting the link is
 * actually sharing.
 *
 * Design: the hero, reduced to a still (redrawn 26 Sep 2026 for the "D"
 * landing - it still said "Sell your agent, not your weekend" and "keep 100%
 * of the revenue", which the page stopped saying). Light, always - see the
 * palette below; the tokens written out as hex (satori reads no oklch). The hero's three faces, pinned to the same silhouettes and seeds,
 * "Monetize your AI agent." with "stranded" pencilled into the gap, and the
 * hero's lead. No "100%" and no runs allowance, the landing's own rules.
 * Fonts are the real Inter, JetBrains Mono and Caveat, fetched as .woff
 * (satori reads woff, not woff2) and cached under node_modules/.cache.
 *
 * Change the card, then bump SHARE_IMAGE_VERSION in src/lib/share-copy.ts:
 * X, Slack, LinkedIn and Facebook cache an image by its URL, so an image
 * changed behind the same address keeps unfurling the old one.
 */
import { createElement as h } from "react";
import { blobatar } from "blobatar/blob";
import { ImageResponse } from "next/dist/compiled/@vercel/og/index.node.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FONT_CACHE = join(ROOT, "node_modules", ".cache", "og-fonts");
const OUT = join(ROOT, "public", "og.png");

// Google's CSS API hands woff2 to a modern browser and woff to an old one.
// satori reads ttf/otf/woff and not woff2, so we ask as an old one.
const ANCIENT_UA =
  "Mozilla/5.0 (Windows NT 5.1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/20.0 Safari/537.36";

const FONTS = [
  { file: "inter-300.woff", name: "Inter", weight: 300, style: "normal", css: "Inter:wght@300" },
  { file: "inter-400.woff", name: "Inter", weight: 400, style: "normal", css: "Inter:wght@400" },
  { file: "inter-600.woff", name: "Inter", weight: 600, style: "normal", css: "Inter:wght@600" },
  { file: "mono-700.woff", name: "JetBrains Mono", weight: 700, style: "normal", css: "JetBrains+Mono:wght@700" },
  { file: "caveat-700.woff", name: "Caveat", weight: 700, style: "normal", css: "Caveat:wght@700" },
];

async function loadFont(spec) {
  const cached = join(FONT_CACHE, spec.file);
  if (existsSync(cached)) return readFile(cached);
  const css = await (
    await fetch(`https://fonts.googleapis.com/css2?family=${spec.css}`, {
      headers: { "User-Agent": ANCIENT_UA },
    })
  ).text();
  const url = /url\((https:[^)]+)\)/.exec(css);
  if (!url) throw new Error(`no font url for ${spec.css}`);
  const data = Buffer.from(await (await fetch(url[1])).arrayBuffer());
  await mkdir(FONT_CACHE, { recursive: true });
  await writeFile(cached, data);
  return data;
}

// The LIGHT tokens from globals.css, converted from oklch. Always light,
// whatever the site defaults to (owner, 27 Sep 2026): a card sits in
// somebody else's feed, most of which is white, and the light hero reads
// best there.
const PAGE_BG = "#f4f4f4"; // --page-bg
const INK = "#000000"; // --ink
const MUTED = "#5d5752"; // --muted-foreground
const ACCENT = "#063fec"; // --accent
const ACCENT_LINE = "rgba(6,63,236,0.35)"; // --accent-line

/** The hero's three faces: same seeds as HeroSection (agentSeed's format),
 *  same SHAPE_TRAIT silhouettes - triangle, boxy, round. */
const FACES = [
  ["stranded:agent:northwind/lease-review", 0.99],
  ["stranded:agent:cadence/weekly-digest", 0.54],
  ["stranded:agent:harbour/inbox-triage", 0.11],
];
function face([seed, shape]) {
  const svg = blobatar(seed, { size: 256, traits: { shape } });
  return h("img", {
    key: seed,
    src: `data:image/svg+xml;base64,${Buffer.from(svg, "utf-8").toString("base64")}`,
    width: 76,
    height: 76,
  });
}

/** GeometricBg's rings at their light-mode alphas (ink/10, /8, /5). */
function ring(size, alpha) {
  return h("div", {
    style: { position: "absolute", display: "flex", width: size, height: size, borderRadius: size, border: `1px solid rgba(0,0,0,${alpha})` },
  });
}

const HEADLINE = { fontSize: 112, lineHeight: 1, letterSpacing: "-0.045em" };

const card = h(
  "div",
  {
    style: {
      width: 1200,
      height: 630,
      display: "flex",
      position: "relative",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: PAGE_BG,
      color: INK,
      fontFamily: "Inter",
    },
  },
  h(
    "div",
    { style: { position: "absolute", top: 0, left: 0, width: 1200, height: 630, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" } },
    ring(1180, 0.1),
    ring(880, 0.08),
    ring(600, 0.05),
  ),
  h(
    "div",
    { style: { position: "absolute", top: 44, left: 56, display: "flex", fontFamily: "JetBrains Mono", fontWeight: 700, fontSize: 16, letterSpacing: "0.22em" } },
    "STRANDED",
  ),
  h(
    "div",
    { style: { position: "absolute", top: 44, right: 56, display: "flex", fontFamily: "JetBrains Mono", fontWeight: 700, fontSize: 16, letterSpacing: "0.12em", color: MUTED } },
    "stranded.page",
  ),
  h(
    "div",
    { style: { display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", marginTop: -6 } },
    h("div", { style: { display: "flex", gap: 30, alignItems: "flex-end" } }, ...FACES.map(face)),
    // "Monetize", semibold, on the highlighter bar.
    h(
      "div",
      { style: { display: "flex", position: "relative", marginTop: 30, ...HEADLINE, fontWeight: 600 } },
      h("div", { style: { position: "absolute", left: 0, right: 0, bottom: 10, height: 24, backgroundColor: ACCENT_LINE } }),
      h("div", { style: { display: "flex" } }, "Monetize"),
    ),
    // "your ‸ AI agent." with the proofreader's insertion under the gap.
    h(
      "div",
      { style: { display: "flex", alignItems: "flex-start", ...HEADLINE, fontWeight: 300 } },
      h("div", { style: { display: "flex" } }, "your"),
      h(
        "div",
        { style: { display: "flex", position: "relative", width: 34, height: 112 } },
        h("div", { style: { position: "absolute", left: 4, top: 86, display: "flex", fontFamily: "Caveat", fontWeight: 700, fontSize: 40, color: ACCENT } }, "^"),
        h("div", { style: { position: "absolute", left: -58, top: 110, display: "flex", fontFamily: "Caveat", fontWeight: 700, fontSize: 44, letterSpacing: 0, color: ACCENT, transform: "rotate(-6deg)" } }, "stranded"),
      ),
      h("div", { style: { display: "flex" } }, "AI agent."),
    ),
    h(
      "div",
      { style: { display: "flex", marginTop: 56, maxWidth: 860, fontSize: 25, fontWeight: 400, lineHeight: 1.45, color: MUTED } },
      "You build the agent and share one link. Every customer signs in, pays you on your own checkout and gets a private copy of it.",
    ),
  ),
  h(
    "div",
    { style: { position: "absolute", bottom: 40, left: 0, right: 0, display: "flex", justifyContent: "center", fontFamily: "JetBrains Mono", fontWeight: 700, fontSize: 13, letterSpacing: "0.24em", color: MUTED } },
    "YOUR MODEL KEY  ·  YOUR TOOLS  ·  YOUR CHECKOUT",
  ),
);

const fonts = await Promise.all(
  FONTS.map(async (spec) => ({
    name: spec.name,
    data: await loadFont(spec),
    weight: spec.weight,
    style: spec.style,
  })),
);

const png = Buffer.from(await new ImageResponse(card, { width: 1200, height: 630, fonts }).arrayBuffer());
await writeFile(OUT, png);
console.log(`wrote ${OUT} (${(png.length / 1024).toFixed(1)} kB)`);
