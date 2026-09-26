import { blobatar } from "blobatar/blob";

// THE PICTURE ON A SHARED LISTING LINK, as a pure function of its words
// (27 Sep 2026). Redrawn as a thumbnail rather than a document: one big
// subject (the agent's own face on a disc of its own colour), a heavy title
// you can read at feed size, who runs it pencilled in the way the landing
// hero pencils in "stranded", and the price as a sticker. Owner's brief was
// "like a YouTube thumbnail, not clickbaity" - so every word is still one a
// builder published, and nothing on it is bigger than the facts are.
//
// Split out of `opengraph-image.tsx` so it can be rendered without a request,
// a D1 or a Worker - which is how it was drawn and checked.
//
// Always the LIGHT tokens, whatever the site defaults to: a card sits in
// somebody else's feed, and most feeds are white. Written as hex because
// satori reads no oklch.
const PAGE_BG = "#f4f4f4"; // --page-bg
const PAPER = "#ffffff"; // --paper
const INK = "#000000"; // --ink
const MUTED = "#5d5752"; // --muted-foreground
const ACCENT = "#063fec"; // --accent

export type ListingCardData = {
  title: string;
  operator: string | null;
  blurb: string | null;
  /** At most three short facts: what it works with, its rating, schedules. */
  facts: string[];
  category: string | null;
  price: string | null;
  address: string | null;
  /** `agentSeed(team, agent)`: the same creature the listing page draws. */
  seed: string;
};

/** Cut to a whole word at or under `max` characters, with an ellipsis only
 *  when something was actually removed. Satori has no line-clamp, so the
 *  clamp has to be on the string. */
export function clamp(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  const kept = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${kept.trimEnd().replace(/[,;:.]+$/, "")}…`;
}

/**
 * The face as a base64 SVG data URI, plus its body colour for the disc.
 *
 * `blobatar/blob` rather than `blobatar/uri`: `blobatarUri` percent-encodes,
 * and satori's data-URI reader is only dependable on the base64 form. The
 * first `fill` in the markup is the body - read off the SVG rather than
 * recomputed, so the disc can never disagree with the face on it.
 */
function face(seed: string): { uri: string; color: string } {
  const svg = blobatar(seed, { size: 512 });
  const color = /fill="(#[0-9a-f]{6})"/i.exec(svg)?.[1] ?? ACCENT;
  return { uri: `data:image/svg+xml;base64,${Buffer.from(svg, "utf-8").toString("base64")}`, color };
}

/** `color` laid over the page at `alpha`, as a solid hex - satori's alpha
 *  compositing on large fills is not something to lean on. */
function tint(color: string, alpha: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const bg = 0xf4;
  return `rgb(${[r, g, b].map((c) => Math.round(c! * alpha + bg * (1 - alpha))).join(",")})`;
}

function titleSize(title: string): number {
  if (title.length <= 10) return 108;
  if (title.length <= 16) return 94;
  if (title.length <= 24) return 80;
  if (title.length <= 34) return 66;
  return 58;
}

function ring(size: number, cx: number, cy: number, alpha: number) {
  return (
    <div
      style={{
        position: "absolute",
        display: "flex",
        left: cx - size / 2,
        top: cy - size / 2,
        width: size,
        height: size,
        borderRadius: size,
        border: `1.5px solid rgba(0,0,0,${alpha})`,
      }}
    />
  );
}

export function ListingCard(d: ListingCardData) {
  const { uri, color } = face(d.seed);
  const title = clamp(d.title, 48);
  // A long title takes two lines at any size that still reads in a feed, so
  // the rest gives way rather than crowding it: one line of blurb, two facts.
  const long = title.length > 24;
  // The disc's centre, deliberately past the right third and a little low,
  // so the face is the first thing the eye lands on and the title the second.
  const cx = 930;
  const cy = 330;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        backgroundColor: PAGE_BG,
        color: INK,
        fontFamily: "Inter",
        overflow: "hidden",
      }}
    >
      {ring(1060, cx, cy, 0.05)}
      {ring(800, cx, cy, 0.08)}
      <div
        style={{
          position: "absolute",
          display: "flex",
          left: cx - 270,
          top: cy - 270,
          width: 540,
          height: 540,
          borderRadius: 540,
          backgroundColor: tint(color, 0.3),
        }}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={uri}
        width={460}
        height={460}
        alt=""
        style={{ position: "absolute", left: cx - 230, top: cy - 250, transform: "rotate(-6deg)" }}
      />

      {d.price && (
        <div
          style={{
            position: "absolute",
            display: "flex",
            right: 64,
            bottom: 70,
            padding: "12px 24px",
            borderRadius: 8,
            backgroundColor: INK,
            color: PAPER,
            fontSize: 40,
            fontWeight: 600,
            letterSpacing: "-0.02em",
            transform: "rotate(-4deg)",
            boxShadow: "0 10px 24px rgba(0,0,0,0.18)",
          }}
        >
          {clamp(d.price, 18)}
        </div>
      )}

      <div
        style={{
          position: "absolute",
          top: 52,
          left: 72,
          display: "flex",
          gap: 14,
          fontFamily: "JetBrains Mono",
          fontWeight: 700,
          fontSize: 16,
          letterSpacing: "0.22em",
        }}
      >
        <div style={{ display: "flex" }}>STRANDED</div>
        {d.category && (
          <div style={{ display: "flex", gap: 14, color: MUTED }}>
            <div style={{ display: "flex" }}>/</div>
            <div style={{ display: "flex" }}>{clamp(d.category, 24).toUpperCase()}</div>
          </div>
        )}
      </div>

      <div
        style={{
          position: "absolute",
          left: 72,
          top: 0,
          bottom: 0,
          width: 580,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: titleSize(title),
            fontWeight: 600,
            lineHeight: 1,
            letterSpacing: "-0.045em",
          }}
        >
          {title}
        </div>
        {d.operator && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              marginTop: 18,
              marginLeft: 4,
              fontFamily: "Caveat",
              fontWeight: 700,
              fontSize: 46,
              lineHeight: 1,
              color: ACCENT,
              transform: "rotate(-3deg)",
            }}
          >
            <div style={{ display: "flex" }}>by {clamp(d.operator, 30)}</div>
            {/* The hero's pencil stroke, pointing at the face - drawn only
                when the name leaves room for it before the disc. */}
            {d.operator.length <= 16 && (
              <svg width="96" height="44" viewBox="0 0 96 44" style={{ marginLeft: 10, marginBottom: 6 }}>
                <path d="M4 34 C 30 44, 66 38, 86 12" stroke={ACCENT} strokeWidth="3.2" fill="none" strokeLinecap="round" />
                <path d="M72 12 L 87 10 L 90 25" stroke={ACCENT} strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </div>
        )}
        {d.blurb && (
          <div
            style={{
              display: "flex",
              marginTop: 26,
              fontSize: 26,
              lineHeight: 1.4,
              color: MUTED,
            }}
          >
            {clamp(d.blurb, long ? 44 : 76)}
          </div>
        )}
        {d.facts.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 28 }}>
            {d.facts.slice(0, long ? 2 : 3).map((fact) => (
              <div
                key={fact}
                style={{
                  display: "flex",
                  padding: "8px 16px",
                  borderRadius: 8,
                  border: "1.5px solid rgba(0,0,0,0.12)",
                  backgroundColor: PAPER,
                  fontSize: 20,
                  color: INK,
                }}
              >
                {clamp(fact, 40)}
              </div>
            ))}
          </div>
        )}
      </div>

      <div
        style={{
          position: "absolute",
          left: 72,
          bottom: 48,
          display: "flex",
          fontFamily: "JetBrains Mono",
          fontWeight: 700,
          fontSize: 15,
          letterSpacing: "0.04em",
          color: MUTED,
        }}
      >
        {d.address ? clamp(d.address, 56) : "stranded.page"}
      </div>
    </div>
  );
}
