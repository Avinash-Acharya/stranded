import { desc, eq, isNotNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";

/**
 * READS AND WRITES FOR THE BLOG (21 Sep 2026).
 *
 * TWO READS, NOT ONE WITH A FLAG. `listPublishedPosts` and `readPublishedPost`
 * filter on `published_at IS NOT NULL` and there is no parameter that turns
 * that off; the console gets `listAllPosts`, a different function. This is the
 * same split `lib/listings.ts` makes and for the same reason - a boolean
 * argument meaning "may I see drafts" is one defaulted wrong away from
 * publishing everything, and the compiler cannot help with it.
 *
 * THE BODY IS NEVER READ ON THE INDEX. A list of ten posts does not need ten
 * bodies, and on a Worker that difference is real: the column is unbounded and
 * the index page is the one a crawler hits most.
 */

export type BlogSummary = {
  slug: string;
  title: string;
  excerpt: string | null;
  author: string | null;
  publishedAt: Date | null;
};

export type BlogPost = BlogSummary & {
  id: string;
  body: string;
  updatedAt: Date;
};

/** How many posts the public index shows. There is no pagination and there
 *  should not be one until there are enough posts to need it - see the note
 *  in the page itself. */
export const BLOG_INDEX_LIMIT = 50;

/**
 * A URL out of a title, and the rules are deliberately narrow: lowercase
 * ASCII letters, digits and single hyphens, nothing else.
 *
 * WHY NOT PRESERVE ACCENTS OR SCRIPT. A slug is something people retype from
 * a talk, paste into a chat that mangles encodings, and read out loud. The
 * loss here is a title rendered less faithfully in an address bar; the cost
 * of the permissive version is a link that works in one client and not
 * another. The title itself is untouched and is what anybody actually reads.
 *
 * Pure, exported and tested, because the console offers this as the default
 * and a slug that changes under an already-shared link cannot be undone.
 */
export function slugify(title: string): string {
  return title
    .normalize("NFKD")
    // Strip combining marks, so "café" becomes "cafe" rather than "caf".
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    // A trailing hyphen can reappear after the slice.
    .replace(/-+$/g, "");
}

/**
 * The first sentence or so of a body, for an index card with no excerpt.
 *
 * Markdown-naive on purpose: it strips the punctuation that reads badly as
 * plain text (`#`, `*`, `>`, link syntax) and leaves everything else. A real
 * parse to get a preview string would mean running the renderer on every row
 * of the index to throw away the result.
 */
export function previewOf(body: string, max = 180): string {
  const flat = body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^[#>\s-]+/gm, " ")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut}…`;
}

/** The public index. Newest first, bodies left in the database. */
export async function listPublishedPosts(d1: D1Database): Promise<BlogSummary[]> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({
      slug: schema.blogPost.slug,
      title: schema.blogPost.title,
      excerpt: schema.blogPost.excerpt,
      author: schema.blogPost.author,
      publishedAt: schema.blogPost.publishedAt,
    })
    .from(schema.blogPost)
    .where(isNotNull(schema.blogPost.publishedAt))
    .orderBy(desc(schema.blogPost.publishedAt))
    .limit(BLOG_INDEX_LIMIT);
  return rows;
}

/** One public post, or null. Null is a 404 whether the row is missing or a
 *  draft - a draft must not be distinguishable from nothing. */
export async function readPublishedPost(
  d1: D1Database,
  slug: string,
): Promise<BlogPost | null> {
  const db = drizzle(d1, { schema });
  const row = await db.query.blogPost.findFirst({
    where: eq(schema.blogPost.slug, slug),
  });
  if (!row || !row.publishedAt) return null;
  return row;
}

/** Every post, drafts included. Console only - never reachable from a page. */
export async function listAllPosts(d1: D1Database): Promise<(BlogSummary & { id: string })[]> {
  const db = drizzle(d1, { schema });
  return db
    .select({
      id: schema.blogPost.id,
      slug: schema.blogPost.slug,
      title: schema.blogPost.title,
      excerpt: schema.blogPost.excerpt,
      author: schema.blogPost.author,
      publishedAt: schema.blogPost.publishedAt,
    })
    .from(schema.blogPost)
    .orderBy(desc(schema.blogPost.updatedAt))
    .limit(200);
}

/** One post for editing, draft or not. Console only. */
export async function readAnyPost(d1: D1Database, slug: string): Promise<BlogPost | null> {
  const db = drizzle(d1, { schema });
  const row = await db.query.blogPost.findFirst({
    where: eq(schema.blogPost.slug, slug),
  });
  return row ?? null;
}

export type PostWrite = {
  slug: string;
  title: string;
  body: string;
  excerpt?: string | null;
  author?: string | null;
  /** True publishes, false returns it to a draft. Publishing twice keeps the
   *  original date - a corrected typo is not a new post, and reordering the
   *  index because somebody fixed a word is wrong. */
  published: boolean;
};

/**
 * Create or update, keyed on the slug.
 *
 * READ-THEN-WRITE, and the read is not incidental: `published_at` must be the
 * moment a post FIRST went public, so re-saving a published post to fix a
 * typo has to keep the old date or the index reorders itself every time
 * somebody corrects a word. That is a decision about the existing row, which
 * an upsert's SET clause cannot see without a COALESCE the query builder
 * would have to be talked into. Two console tabs saving at once is the only
 * race here and its worst outcome is the later body winning, which is what
 * anybody would expect.
 */
export async function upsertPost(d1: D1Database, post: PostWrite): Promise<void> {
  const db = drizzle(d1, { schema });
  const now = new Date();
  const existing = await db.query.blogPost.findFirst({
    where: eq(schema.blogPost.slug, post.slug),
  });
  const publishedAt = post.published ? (existing?.publishedAt ?? now) : null;
  const fields = {
    title: post.title,
    body: post.body,
    excerpt: post.excerpt ?? null,
    author: post.author ?? null,
    publishedAt,
    updatedAt: now,
  };

  if (existing) {
    await db.update(schema.blogPost).set(fields).where(eq(schema.blogPost.slug, post.slug));
    return;
  }
  await db
    .insert(schema.blogPost)
    .values({ id: crypto.randomUUID(), slug: post.slug, createdAt: now, ...fields });
}

export async function deletePost(d1: D1Database, slug: string): Promise<void> {
  const db = drizzle(d1, { schema });
  await db.delete(schema.blogPost).where(eq(schema.blogPost.slug, slug));
}
