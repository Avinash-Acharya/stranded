import { getCloudflareContext } from "@opennextjs/cloudflare";
import { verifyPlatformAdmin } from "@/lib/platform-admin";
import { deletePost, listAllPosts, readAnyPost, slugify, upsertPost } from "@/lib/blog";

/**
 * THE BLOG'S WRITE SURFACE (21 Sep 2026) - one route, four methods, and the
 * only client is the static operator console at `apps/admin`.
 *
 * SAME GATE AS EVERY OTHER /api/platform ROUTE, and it is not a session:
 * `verifyPlatformAdmin` takes `PLATFORM_ADMIN_SECRET` out of the caller's own
 * header and asks the `agent` Worker - which is the one Worker that holds it -
 * whether it is right. Nothing about a blog post needs a user account, and
 * hanging this off one would mean a founder's ordinary login could publish to
 * the marketing site.
 *
 * NOT A SESSION ALSO MEANS NOT A CSRF TARGET. There is no cookie here, so a
 * page on another origin cannot write anything by making a request from a
 * logged-in browser; the secret has to be in the header, and only the console
 * has it.
 *
 * `access-control-allow-origin: *` IS DELIBERATE AND SAFE HERE for the same
 * reason the teams route sets it: `apps/admin` is a separate Worker on its
 * own hostname, so every call is cross-origin, and a wildcard with no
 * credentials mode grants nobody anything they could not do with curl. The
 * secret is the gate; the origin never was.
 *
 * GET WITH NO SLUG LISTS EVERYTHING, DRAFTS INCLUDED - which is exactly what
 * the public reads must never do. That is why it calls `listAllPosts` rather
 * than `listPublishedPosts` with a flag: the two live in different functions
 * so this route cannot accidentally become the public one.
 */

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type, x-platform-admin-secret",
};

/** Longest body we will store. Generous - this is prose, and a very long post
 *  is still tiny next to a D1 row limit - but not unbounded, because the
 *  console is a textarea and a paste accident should fail with a sentence. */
const MAX_BODY_CHARS = 200_000;
const MAX_TITLE_CHARS = 200;
const MAX_EXCERPT_CHARS = 400;

export async function OPTIONS() {
  return new Response(null, { headers: CORS });
}

export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const check = await verifyPlatformAdmin(env.AGENT, request.headers);
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: check.status, headers: CORS });
  }

  const slug = new URL(request.url).searchParams.get("slug");
  if (slug) {
    const post = await readAnyPost(env.DB, slug);
    if (!post) return Response.json({ error: "No such post." }, { status: 404, headers: CORS });
    return Response.json({ post }, { headers: CORS });
  }

  return Response.json({ posts: await listAllPosts(env.DB) }, { headers: CORS });
}

export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const check = await verifyPlatformAdmin(env.AGENT, request.headers);
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: check.status, headers: CORS });
  }

  const body = (await request.json().catch(() => null)) as {
    slug?: unknown;
    title?: unknown;
    body?: unknown;
    excerpt?: unknown;
    author?: unknown;
    published?: unknown;
  } | null;
  if (!body) return Response.json({ error: "Expected JSON." }, { status: 400, headers: CORS });

  const title = typeof body.title === "string" ? body.title.trim() : "";
  const text = typeof body.body === "string" ? body.body : "";
  if (!title) return Response.json({ error: "A title is required." }, { status: 400, headers: CORS });
  if (!text.trim()) {
    return Response.json({ error: "A body is required." }, { status: 400, headers: CORS });
  }
  if (title.length > MAX_TITLE_CHARS || text.length > MAX_BODY_CHARS) {
    return Response.json({ error: "That is too long to store." }, { status: 413, headers: CORS });
  }

  // The console offers a slug and usually sends one; falling back to the
  // title keeps a one-field post possible. An empty result means a title with
  // nothing sluggable in it, which is a 400 rather than a row at `/blog/`.
  const slug = slugify(typeof body.slug === "string" && body.slug.trim() ? body.slug : title);
  if (!slug) {
    return Response.json(
      { error: "That title has no letters or digits to build a URL from." },
      { status: 400, headers: CORS },
    );
  }

  const excerpt =
    typeof body.excerpt === "string" && body.excerpt.trim()
      ? body.excerpt.trim().slice(0, MAX_EXCERPT_CHARS)
      : null;

  await upsertPost(env.DB, {
    slug,
    title,
    body: text,
    excerpt,
    author: typeof body.author === "string" && body.author.trim() ? body.author.trim() : null,
    published: body.published === true,
  });

  return Response.json({ ok: true, slug }, { headers: CORS });
}

export async function DELETE(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const check = await verifyPlatformAdmin(env.AGENT, request.headers);
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: check.status, headers: CORS });
  }

  const slug = new URL(request.url).searchParams.get("slug");
  if (!slug) return Response.json({ error: "Which post?" }, { status: 400, headers: CORS });

  await deletePost(env.DB, slug);
  return Response.json({ ok: true }, { headers: CORS });
}
