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
 * "Gumroad for AI agents." (Gumroad's wordmark, as the hero draws it, since
 * 29 Sep 2026) with "stranded" pencilled into the gap, and the hero's lead. No "100%" and no runs allowance, the landing's own rules.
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

// assets.gumroad.com/images/logo.svg, the same path HeroSection.tsx draws.
const GUMROAD_D =
  "M93.293.778c-3.243 0-6.413 2.805-6.777 6.858V1.112h-4.657v19.671h4.714v-9.521c0-2.667 1.979-6.43 6.72-6.43zm49.485 16.856V4.157h2.731c3.641 0 6.599 2.174 6.599 6.63s-2.958 6.847-6.599 6.847zm-4.665 3.152h7.965c4.892 0 10.922-3.043 10.922-9.999 0-6.847-6.03-9.673-10.922-9.673h-7.965zm-17.889-9.78c0-3.587 1.934-6.521 5.12-6.521 3.072 0 4.779 2.934 4.779 6.52 0 3.587-1.707 6.522-4.779 6.522-3.186 0-5.12-2.935-5.12-6.521m-4.779.217c0 5.869 3.186 9.999 8.192 9.999 3.641 0 5.803-2.282 6.941-5.978v5.543h4.664V1.116h-4.664v5.216C129.554 2.855 127.392.79 123.979.79c-5.12 0-8.534 4.456-8.534 10.433M9.216 21.222C3.413 21.222 0 16.766 0 11.223 0 5.463 3.755.79 10.923.79c7.395 0 9.898 4.782 10.012 7.499h-5.347c-.114-1.522-1.48-3.804-4.78-3.804-3.526 0-5.802 2.934-5.802 6.52 0 3.587 2.276 6.522 5.803 6.522 3.186 0 4.551-2.391 5.12-4.782h-5.12v-1.957h10.743v10H16.84v-6.304c-.341 2.282-1.82 6.738-7.623 6.738Zm21.892-.002c-4.437 0-7.168-2.825-7.168-8.477V1.114h4.779v11.63c0 2.934 1.479 4.347 3.982 4.347 4.892 0 6.713-5.76 6.713-9.782V1.114h4.778v19.672h-4.664v-7.282c-.91 4.021-3.414 7.717-8.42 7.717ZM72.741.778c-4.077 0-6.649 3.762-7.488 7.24-.144-4.66-2.544-7.24-6.383-7.24-3.318 0-6.396 2.826-7.195 7.297V1.113h-4.658v19.672h4.718v-7.052c0-1.749.763-8.924 5.512-8.924 3.077 0 3.398 2.651 3.398 6.275v9.701h4.716v-7.052c0-1.749.794-8.924 5.544-8.924 3.074 0 3.392 2.651 3.392 6.275v9.701h4.722V9.15c.022-5.582-2.042-8.37-6.278-8.37Zm30.674 0C97.306.778 93.168 5.353 93.168 11c0 6.221 3.936 10.22 10.247 10.22 6.108 0 10.32-4.574 10.32-10.22 0-6.222-4.013-10.222-10.32-10.222m0 16.96c-3.556 0-5.86-2.875-5.86-6.738s2.312-6.74 5.86-6.74c3.547 0 5.766 2.876 5.766 6.74 0 3.863-2.221 6.739-5.766 6.739Z";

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
    // Gumroad's wordmark on the highlighter bar.
    h(
      "div",
      { style: { display: "flex", position: "relative", marginTop: 38, marginBottom: 14, padding: "0 8px" } },
      h("div", { style: { position: "absolute", left: 0, right: 0, bottom: -8, height: 24, backgroundColor: ACCENT_LINE } }),
      h(
        "svg",
        { width: 514, height: 72, viewBox: "0 0 157 22" },
        h("path", { fill: INK, d: GUMROAD_D }),
      ),
    ),
    // "for ‸ AI agents." with the proofreader's insertion under the gap.
    h(
      "div",
      { style: { display: "flex", alignItems: "flex-start", ...HEADLINE, fontWeight: 300 } },
      h("div", { style: { display: "flex" } }, "for"),
      h(
        "div",
        { style: { display: "flex", position: "relative", width: 34, height: 112 } },
        h("div", { style: { position: "absolute", left: 4, top: 86, display: "flex", fontFamily: "Caveat", fontWeight: 700, fontSize: 40, color: ACCENT } }, "^"),
        h("div", { style: { position: "absolute", left: -58, top: 110, display: "flex", fontFamily: "Caveat", fontWeight: 700, fontSize: 44, letterSpacing: 0, color: ACCENT, transform: "rotate(-6deg)" } }, "stranded"),
      ),
      h("div", { style: { display: "flex" } }, "AI agents."),
    ),
    h(
      "div",
      { style: { display: "flex", marginTop: 56, maxWidth: 860, fontSize: 25, fontWeight: 400, lineHeight: 1.45, color: MUTED } },
      "Build a domain-specific AI agent in 10 minutes. No code, just chat. Get a link and start selling.",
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
