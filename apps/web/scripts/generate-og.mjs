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
 * Design: the hero, reduced to a still. Same tokens (--page-bg #f4f4f4,
 * --ink #000), same concentric GeometricBg rings at the same alphas, same
 * triangle/square/circle glyph row, same thin uppercase headline with the
 * rotating word frozen on "sleep." - the one it should be, since it is the
 * pillar the product name is about. Fonts are the real Inter and JetBrains
 * Mono, fetched as .woff (satori reads woff, not woff2) and cached under
 * node_modules/.cache, so the card is not rendered in a fallback face.
 */
import { createElement as h } from "react";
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
  { file: "inter-200.woff", name: "Inter", weight: 200, style: "normal", css: "Inter:wght@200" },
  { file: "inter-400.woff", name: "Inter", weight: 400, style: "normal", css: "Inter:wght@400" },
  { file: "inter-300i.woff", name: "Inter", weight: 300, style: "italic", css: "Inter:ital,wght@1,300" },
  { file: "mono-400.woff", name: "JetBrains Mono", weight: 400, style: "normal", css: "JetBrains+Mono:wght@400" },
  { file: "mono-700.woff", name: "JetBrains Mono", weight: 700, style: "normal", css: "JetBrains+Mono:wght@700" },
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

const INK = "#000";
const PAGE_BG = "#f4f4f4";

/** GeometricBg's three rings, at the alphas HarmonyComponents picked against
 *  this exact canvas, nudged up. The hero animates these rings, so a 5-10%
 *  hairline is enough to register there; a still has no motion to catch the
 *  eye and they disappeared entirely at OG scale. Sized off the md
 *  breakpoint's 80/60/40vw, scaled to the card. */
function ring(size, alpha) {
  return h("div", {
    style: {
      position: "absolute",
      display: "flex",
      width: size,
      height: size,
      borderRadius: size,
      border: `1px solid rgba(0,0,0,${alpha})`,
    },
  });
}

/** The lucide Triangle/Square/Circle trio from the hero, at strokeWidth 2. */
function glyphs() {
  const common = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: INK, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" };
  return h(
    "div",
    { style: { display: "flex", gap: 18 } },
    h("svg", { ...common, key: "t" }, h("path", { d: "M12 2 L22 20 L2 20 Z" })),
    h("svg", { ...common, key: "s" }, h("rect", { x: 3, y: 3, width: 18, height: 18 })),
    h("svg", { ...common, key: "c" }, h("circle", { cx: 12, cy: 12, r: 10 })),
  );
}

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
  // Rings first, so everything else sits on top of them.
  h(
    "div",
    { style: { position: "absolute", top: 0, left: 0, width: 1200, height: 630, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" } },
    ring(1080, 0.13),
    ring(800, 0.1),
    ring(548, 0.07),
  ),
  // The hero's fixed inset hairline frame (`m-3 border border-ink`).
  h("div", { style: { position: "absolute", top: 14, left: 14, right: 14, bottom: 14, border: `1px solid ${INK}` } }),

  // Wordmark, top-left inside the frame - the nav's position, in the nav's face.
  h(
    "div",
    { style: { position: "absolute", top: 46, left: 52, display: "flex", fontFamily: "JetBrains Mono", fontWeight: 700, fontSize: 15, letterSpacing: "0.22em", textTransform: "uppercase" } },
    "Stranded",
  ),

  // Centre column.
  h(
    "div",
    { style: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "0 80px", marginTop: 8 } },
    glyphs(),
    h(
      "div",
      { style: { display: "flex", flexDirection: "column", alignItems: "center", marginTop: 30, fontSize: 100, fontWeight: 200, lineHeight: 0.9, letterSpacing: "-0.03em", textTransform: "uppercase" } },
      h("div", { style: { display: "flex" } }, "Your agents"),
      h("div", { style: { display: "flex" } }, "never"),
      h("div", { style: { display: "flex", fontWeight: 300, fontStyle: "italic" } }, "sleep."),
    ),
    h(
      "div",
      { style: { display: "flex", marginTop: 32, maxWidth: 800, fontSize: 23, fontWeight: 400, lineHeight: 1.45, color: "rgba(0,0,0,0.7)" } },
      "A fleet of background agents for your team and their coding agent, sharing one memory.",
    ),
  ),

  // The hero's quiet bottom line, same three claims, same letterspacing.
  h(
    "div",
    { style: { position: "absolute", bottom: 44, left: 0, right: 0, display: "flex", justifyContent: "center", fontFamily: "JetBrains Mono", fontSize: 13, letterSpacing: "0.24em", textTransform: "uppercase", color: "rgba(0,0,0,0.55)" } },
    "Bring your own model  ·  Your own MCP servers  ·  No per-seat, no per-run",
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
