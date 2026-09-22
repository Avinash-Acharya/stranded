import { blobatarUri } from "blobatar/uri";
import type { Expression } from "blobatar/expression";
import { cn } from "@/lib/utils";

// A FACE FOR SOMETHING THAT HAS NO PICTURE (21 Sep 2026).
//
// Nobody uploads an avatar here - there is no upload anywhere in this
// product and there is not going to be one - so a team, an agent and a
// customer were all being drawn as either an initial in a square or nothing
// at all. A deterministic blobatar is the same creature everywhere the same
// name appears, costs no request and stores nothing.
//
// `blobatar/uri` RATHER THAN `@blobatar/react`. The React adapter is a
// client component (it calls useMemo), and half the call sites here - the
// directory grid, a listing page, the customer dashboard - are server
// components. `blobatarUri` is a pure string function, so one component
// works in both worlds and no page grows a "use client" boundary it did not
// already have.
//
// THE SEED IS AN ADDRESS, NOT A DISPLAY NAME (see the helpers below). A
// display name is edited; a blobatar that changes when somebody renames
// their agent is not an identity, it is decoration that lies.

/** A team, addressed by the slug that is already in its public URL. */
export const teamSeed = (teamSlug: string) => `stranded:team:${teamSlug}`;

/** One agent. Qualified by team, because `triage` belongs to whoever
 *  registered it and two operators may both have one - on the directory grid
 *  they sit in the same row. */
export const agentSeed = (teamSlug: string, agentName: string) =>
  `stranded:agent:${teamSlug}/${agentName}`;

/** A person. The email is what every surface here already holds for the
 *  signed-in account, and Google is the only sign-in method, so it is stable
 *  for as long as the account is. */
export const personSeed = (email: string) => `stranded:user:${email.trim().toLowerCase()}`;

// PINNING A SILHOUETTE, WHICH ONLY THE LANDING PAGE MAY DO (22 Sep 2026).
//
// The package picks a shape from the seed - that is what makes a blobatar an
// identity - and `traits: { shape }` overrides it with the 0-1 position the
// hash would otherwise have produced. Anywhere the face stands for a real
// team, agent or person, overriding it would be drawing the wrong creature,
// so nothing in the app does. The hero and the closing CTA are the exception:
// their three faces are a MARK rather than three particular agents, and the
// mark they replaced was a triangle, a square and a circle.
//
// The positions are the upper edges of blobatar's own weighted bands
// (node_modules/blobatar/src/styles/blob.ts): round < 0.22, organic < 0.48,
// boxy < 0.6, ... triangle < 1. Read there, not remembered - the table is
// frozen per major, so these are stable until blobatar 3.
export const SHAPE_TRAIT = {
  round: { shape: 0.11 },
  boxy: { shape: 0.54 },
  triangle: { shape: 0.99 },
} as const;

export function Blobatar({
  seed,
  size = 32,
  title,
  expression,
  className,
}: {
  /** One of the three helpers above, never a raw display name. */
  seed: string;
  size?: number;
  /** A pose, imported as a value from `blobatar/expression` - a string would
   *  make every page carry the whole roster. Omitted is `idle`, which renders
   *  byte-identical markup to passing nothing at all. Cycling through poses
   *  is `LiveBlobatar`'s job, not this one's. */
  expression?: Expression;
  /** Only when the blobatar is the ONLY thing naming who it is for. Every
   *  call site here prints the name beside it, so the default is decorative
   *  and silent to a screen reader rather than saying the name twice. */
  title?: string;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={blobatarUri(seed, { expression })}
      width={size}
      height={size}
      alt={title ?? ""}
      aria-hidden={title ? undefined : true}
      // NO BACKDROP AND NO FRAME (21 Sep 2026). The body IS the avatar -
      // blobatar's own default - and a disc behind it turned every face into
      // a chip of pale grey that fought the dark theme. Nothing to clip
      // either: a sun's rays and a nub's bumps sit outside the body circle,
      // and `rounded-full` was cutting them off.
      className={cn("shrink-0", className)}
      style={{ width: size, height: size }}
    />
  );
}
