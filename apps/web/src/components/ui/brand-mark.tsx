import { cn } from "@/lib/utils";

// Third-party brand marks - the vendors' own artwork, not our silhouettes of
// it. These were hand-drawn inline SVG in currentColor until Sep 2026 (an
// asterisk for Claude, a wireframe cube for Cursor, angle brackets for
// Codex), and the reasons given were that a remote logo is a third-party
// request on an authenticated page and that a monochrome mark is the only
// thing that survives both themes without a per-logo dark variant.
//
// The first is answered by serving them ourselves: these are files in
// public/, so they are same-origin, cost no cross-origin request, and tell
// nobody else that this page was opened. The second is answered per logo,
// which is why there is one URL here and not two:
//
//   claude  coral on transparent, reads on either ground
//   codex   blue blob with a white glyph, same
//   cursor  the greyscale cube - its light faces carry the shape against a
//           dark background and its dark faces carry it against a light one,
//           so the silhouette survives either way round
//   slack   drawn to sit on black or white, which is exactly what the
//           inverting "Add to Slack" slab asks of it on hover
//
// Contrast vendor-connections.tsx, which holds two URLs per vendor: those
// logos are uploaded per deployment and could be anything, including a black
// wordmark that disappears. These four are known.
//
// Each is 128px webp resized from the vendor's original with sharp. The
// largest any of them renders is 28px, so the files are 2-6 KB; regenerate
// rather than upscale if something ever needs a bigger one.
export const BRAND_MARKS = {
  claude: "/logos/claude.webp",
  codex: "/logos/codex.webp",
  cursor: "/logos/cursor.webp",
  slack: "/logos/slack.webp",
} as const;

export type BrandMarkName = keyof typeof BRAND_MARKS;

/**
 * `alt=""` on purpose. Every caller prints the brand's name in text right
 * beside the mark, so a described image only makes a screen reader say it
 * twice.
 */
export function BrandMark({ brand, className }: { brand: BrandMarkName; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={BRAND_MARKS[brand]}
      alt=""
      aria-hidden
      loading="lazy"
      decoding="async"
      className={cn("object-contain", className)}
    />
  );
}
