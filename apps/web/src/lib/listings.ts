import { and, desc, eq, isNotNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";
import { parseDemo, type TranscriptTurn } from "./listing-demo";
import { parseDisclosure, type AgentDisclosure } from "./disclosure";

// READS AND WRITES OF THE PUBLIC LISTING INDEX - see `agent_listing` in
// schema.ts for why this one table lives in D1 rather than on a Durable
// Object.
//
// KNOWN GAP, WRITTEN DOWN RATHER THAN QUIETLY LIVED WITH: a platform
// SUSPENSION does not take a listing down. The kill switch lives on the agent
// Worker (`suspended_at` on the team registry) and is pressed from the
// operator console, which talks to that Worker directly - and that Worker
// cannot read D1 at all, by design. So a suspended agent keeps its card in the
// directory until somebody unpublishes it here. What a visitor gets is a
// listing whose "Start using it" button leads to an agent that says it is
// unavailable, which is wrong but not dangerous - nothing is reachable that
// should not be. Closing it properly means the suspension passing through a
// surface that can see both stores; the deletion path already does
// (`/api/team/agent/[name]`), and this one does not.
//
// THE SLUG AND THE OPERATOR'S NAME ARE JOINED, NEVER COPIED. Both live on
// `organization` and both are editable there; a denormalized copy here would
// go stale the first time somebody renamed their org, and the symptom would be
// a directory full of links to addresses that no longer resolve. The join is
// one indexed lookup, on a page that is cacheable anyway.

/** One listing as the public surfaces render it. */
export type PublicListing = {
  teamSlug: string;
  operatorName: string;
  agentName: string;
  displayName: string;
  category: string | null;
  summary: string | null;
  purpose: string | null;
  pricingNote: string | null;
  demo: TranscriptTurn[];
  demoRecordedAt: string | null;
  /** The agent's own instructions, as published. Null on a listing written
   *  before the column existed - "not captured yet", not "no instructions". */
  instructions: string | null;
  /** What the agent actually reaches, machine-generated. Null for the same
   *  reason, and rendered as absent rather than as an agent with nothing
   *  connected - those are very different claims. */
  disclosure: AgentDisclosure | null;
  publishedAt: string | null;
};

type Row = {
  agentName: string;
  displayName: string;
  category: string | null;
  summary: string | null;
  purpose: string | null;
  pricingNote: string | null;
  demo: string;
  demoRecordedAt: Date | null;
  instructions: string | null;
  disclosure: string | null;
  publishedAt: Date | null;
  teamSlug: string | null;
  operatorName: string;
};

function toPublic(row: Row): PublicListing {
  return {
    // `organization.slug` is nullable in better-auth's schema but is set for
    // every team this product creates, and a team without one has no public
    // address at all. Falling back to the empty string keeps the type honest;
    // the callers below filter such rows out rather than linking to `//agent`.
    teamSlug: row.teamSlug ?? "",
    operatorName: row.operatorName,
    agentName: row.agentName,
    displayName: row.displayName,
    category: row.category,
    summary: row.summary,
    purpose: row.purpose,
    pricingNote: row.pricingNote,
    demo: parseDemo(row.demo),
    demoRecordedAt: row.demoRecordedAt?.toISOString() ?? null,
    instructions: row.instructions,
    disclosure: parseDisclosure(row.disclosure),
    publishedAt: row.publishedAt?.toISOString() ?? null,
  };
}

const SELECTION = {
  agentName: schema.agentListing.agentName,
  displayName: schema.agentListing.displayName,
  category: schema.agentListing.category,
  summary: schema.agentListing.summary,
  purpose: schema.agentListing.purpose,
  pricingNote: schema.agentListing.pricingNote,
  demo: schema.agentListing.demo,
  demoRecordedAt: schema.agentListing.demoRecordedAt,
  instructions: schema.agentListing.instructions,
  disclosure: schema.agentListing.disclosure,
  publishedAt: schema.agentListing.publishedAt,
  teamSlug: schema.organization.slug,
  operatorName: schema.organization.name,
} as const;

/**
 * The published listing at `/<slug>/<agent>`, or null.
 *
 * Unpublished reads as absent, deliberately: a taken-down listing and one that
 * never existed are the same fact to a stranger, and distinguishing them would
 * turn this into a probe for which agents an operator is working on.
 */
export async function getPublishedListing(
  d1: D1Database,
  params: { teamSlug: string; agentName: string },
): Promise<PublicListing | null> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select(SELECTION)
    .from(schema.agentListing)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.agentListing.organizationId))
    .where(
      and(
        eq(schema.organization.slug, params.teamSlug),
        eq(schema.agentListing.agentName, params.agentName),
        isNotNull(schema.agentListing.publishedAt),
      ),
    )
    .limit(1);
  const row = rows[0];
  return row ? toPublic(row as Row) : null;
}

/** Every published listing, newest first. The directory's whole data source. */
export async function listPublishedListings(
  d1: D1Database,
  limit = 60,
): Promise<PublicListing[]> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select(SELECTION)
    .from(schema.agentListing)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.agentListing.organizationId))
    .where(isNotNull(schema.agentListing.publishedAt))
    .orderBy(desc(schema.agentListing.publishedAt))
    .limit(limit);
  return (rows as Row[]).map(toPublic).filter((listing) => listing.teamSlug !== "");
}

/** One row of the sitemap: an address and when it last changed. */
export type ListingSitemapEntry = {
  teamSlug: string;
  agentName: string;
  lastModified: Date;
};

/**
 * Every published listing, as addresses for `app/sitemap.ts`.
 *
 * A SEPARATE QUERY RATHER THAN A REUSE OF `listPublishedListings`, for two
 * reasons that both come down to shape. That one selects the demo transcript
 * - a JSON blob per row, sometimes several kilobytes - which a sitemap has no
 * use for and which would be the bulk of the bytes read. And it is capped at
 * sixty, because the directory renders a grid somebody has to scroll; a
 * sitemap is not read by a person and wants the whole set, so the cap here is
 * a protocol limit rather than a design one.
 *
 * `lastModified` is `updated_at`, not `published_at`: a builder who rewrites
 * their summary without unpublishing has changed the page, and a crawler that
 * was told otherwise has no reason to come back for it.
 *
 * FIFTY THOUSAND is the sitemap protocol's own per-file limit. Passing it
 * means an index file and paging, which is a real thing to build and not one
 * worth building for a directory that currently holds none - so the cap is
 * here, named, and the day it binds is the day the index file is written.
 */
export const SITEMAP_MAX_URLS = 50_000;

export async function listListingSitemapEntries(
  d1: D1Database,
  limit = SITEMAP_MAX_URLS,
): Promise<ListingSitemapEntry[]> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({
      agentName: schema.agentListing.agentName,
      teamSlug: schema.organization.slug,
      updatedAt: schema.agentListing.updatedAt,
      publishedAt: schema.agentListing.publishedAt,
    })
    .from(schema.agentListing)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.agentListing.organizationId))
    .where(isNotNull(schema.agentListing.publishedAt))
    .orderBy(desc(schema.agentListing.publishedAt))
    .limit(limit);
  return rows
    .filter((row): row is typeof row & { teamSlug: string } => Boolean(row.teamSlug))
    .map((row) => ({
      teamSlug: row.teamSlug,
      agentName: row.agentName,
      // Both columns are nullable in the schema; `published_at` is not null
      // here by the WHERE above, and `updated_at` has a default. The epoch
      // fallback exists so a malformed row is a bad date rather than a thrown
      // sitemap - one page missing its lastmod is invisible, a 500 is not.
      lastModified: row.updatedAt ?? row.publishedAt ?? new Date(0),
    }));
}

/** One builder's own row, published or not - what their Listing tab renders. */
export async function getOwnListing(
  d1: D1Database,
  params: { organizationId: string; agentName: string },
): Promise<PublicListing | null> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select(SELECTION)
    .from(schema.agentListing)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.agentListing.organizationId))
    .where(
      and(
        eq(schema.agentListing.organizationId, params.organizationId),
        eq(schema.agentListing.agentName, params.agentName),
      ),
    )
    .limit(1);
  const row = rows[0];
  return row ? toPublic(row as Row) : null;
}

/**
 * Write the snapshot. One function for publish, re-publish and take-down,
 * because they differ only in what `publishedAt` ends up as - and a separate
 * `unpublish` would be a second place that has to remember not to drop the
 * demo on the way past.
 */
export async function upsertListing(
  d1: D1Database,
  input: {
    organizationId: string;
    agentName: string;
    displayName: string;
    category: string | null;
    summary: string | null;
    purpose: string | null;
    pricingNote: string | null;
    demo: TranscriptTurn[];
    instructions: string | null;
    disclosure: AgentDisclosure | null;
    publishedAt: Date | null;
  },
): Promise<void> {
  const db = drizzle(d1, { schema });
  const id = `${input.organizationId}/${input.agentName}`;
  const now = new Date();
  const values = {
    id,
    organizationId: input.organizationId,
    agentName: input.agentName,
    displayName: input.displayName,
    category: input.category,
    summary: input.summary,
    purpose: input.purpose,
    pricingNote: input.pricingNote,
    demo: JSON.stringify(input.demo),
    // Stamped from the write, not from the turns: the turns carry the Session's
    // own timestamps and a conversation can be older than the decision to
    // publish it, which is the thing a reader wants dated.
    demoRecordedAt: now,
    instructions: input.instructions,
    // Stored as text so the column is one thing rather than nine, and read
    // back through a parser that tolerates a shape written by an older
    // deploy - see `parseDisclosure`.
    disclosure: input.disclosure ? JSON.stringify(input.disclosure) : null,
    publishedAt: input.publishedAt,
    updatedAt: now,
  };
  await db
    .insert(schema.agentListing)
    .values(values)
    .onConflictDoUpdate({ target: schema.agentListing.id, set: values });
}

/** Take a listing down without touching anything else - used when an agent is
 *  deleted, where there is no new snapshot to write. */
export async function unpublishListing(
  d1: D1Database,
  params: { organizationId: string; agentName: string },
): Promise<void> {
  const db = drizzle(d1, { schema });
  await db
    .update(schema.agentListing)
    .set({ publishedAt: null, updatedAt: new Date() })
    .where(
      and(
        eq(schema.agentListing.organizationId, params.organizationId),
        eq(schema.agentListing.agentName, params.agentName),
      ),
    );
}
