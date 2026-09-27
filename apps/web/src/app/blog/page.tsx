import type { Metadata } from "next";
import Link from "next/link";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { Navbar } from "@/components/landing/Navbar";
import { Footer } from "@/components/landing/Footer";
import { listPublishedPosts, type BlogSummary } from "@/lib/blog";

export const metadata: Metadata = {
  title: "Blog: building and monetizing AI agents — Stranded",
  description:
    "Guides on building, pricing and selling vertical AI agents: pricing models, real numbers, and what it takes to get paying customers.",
  alternates: { canonical: "/blog" },
};

// DYNAMIC, NOT BUILT, for the reason the sitemap gives for its own version of
// this: posts live in D1 and are written from the operator console, and this
// app deploys by hand. A page frozen at build time would mean every post
// needed a Worker upload to appear - which is the friction that stops the
// blog being written at all, and the whole argument for putting posts in a
// table rather than in the repo.
export const dynamic = "force-dynamic";

// A FAILED READ IS AN EMPTY BLOG, NOT A 500. Same stance as the sitemap: a
// marketing page that errors is worse than one that is briefly short of its
// content, and there is nothing here a visitor loses permanently.
async function readPosts(): Promise<BlogSummary[]> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    return await listPublishedPosts(env.DB);
  } catch {
    return [];
  }
}

function formatDate(date: Date | null): string {
  if (!date) return "";
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

export default async function BlogIndexPage() {
  const posts = await readPosts();

  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background font-sans text-foreground">
      <Navbar />

      <main className="flex-grow bg-[var(--page-bg)] px-6 pb-24 pt-32 text-ink md:px-12 md:pt-48">
        <div className="mx-auto max-w-4xl">
          <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
            Blog
          </p>
          <h1 className="mb-4 text-4xl font-thin uppercase tracking-tight md:text-6xl">
            Notes <span className="font-normal italic">from here</span>
          </h1>
          <p className="mb-12 max-w-xl text-base font-light leading-relaxed text-ink/55">
            What we are building, what we got wrong, and what we learned about selling an
            agent to somebody who does not care how it works.
          </p>

          {posts.length === 0 ? (
            <p className="border-t border-ink/15 pt-8 text-base font-light leading-relaxed text-ink/55">
              Nothing published yet. The <Link href="/docs" className="underline underline-offset-4">docs</Link>{" "}
              are the thing to read in the meantime.
            </p>
          ) : (
            // A ROW PER POST, NOT A GRID OF CARDS. A card grid needs an image
            // per post to not look broken, and there are no images - so rows,
            // where the title carries the weight and the date sits in mono
            // beside it.
            <ul className="border-t border-ink/15">
              {posts.map((post) => (
                <li key={post.slug} className="border-b border-ink/15">
                  <Link
                    href={`/blog/${post.slug}`}
                    className="group flex flex-col gap-2 py-7 transition-opacity hover:opacity-70 md:flex-row md:items-baseline md:gap-8"
                  >
                    <time className="shrink-0 font-mono text-[11px] uppercase tracking-[0.12em] text-ink/40 md:w-40">
                      {formatDate(post.publishedAt)}
                    </time>
                    <div className="min-w-0">
                      <h2 className="text-xl font-light leading-tight tracking-tight md:text-2xl">
                        {post.title}
                      </h2>
                      {post.excerpt && (
                        <p className="mt-2 text-[13px] font-light leading-snug text-ink/50 md:text-sm">
                          {post.excerpt}
                        </p>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
