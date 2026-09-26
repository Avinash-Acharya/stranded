import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { LegalShell } from "@/components/legal/legal-shell";
import { previewOf, readPublishedPost, type BlogPost } from "@/lib/blog";
import { SITE_SHARE_IMAGE } from "@/lib/share-copy";

export const dynamic = "force-dynamic";

// THE BODY IS RENDERED WITH NO CUSTOM COMPONENT MAP, on purpose. It sits
// inside `.legal-content`, which already styles h2/h3/p/ul/li/a/code/table
// for the Terms and the Privacy page - so the markdown inherits the house
// prose style by being in the right box, and there is no second definition
// of "what a heading looks like" to keep in step with the first.
//
// `react-markdown` renders real React elements and never touches
// `dangerouslySetInnerHTML`, which is the reason the body column stores
// markdown rather than HTML: the console that writes these rows
// authenticates with a hand-typed platform secret, and stored HTML would
// turn one leaked secret into stored XSS on the marketing site.

async function readPost(slug: string): Promise<BlogPost | null> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    return await readPublishedPost(env.DB, slug);
  } catch {
    // Distinct from "no such post" in cause and identical in effect, and that
    // is the right call for one page: a reader gets a 404 they can retry
    // rather than a 500, and a draft stays indistinguishable from nothing.
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await readPost(slug);
  if (!post) return { title: "Not found — Stranded" };
  return {
    title: `${post.title} — Stranded`,
    description: post.excerpt ?? previewOf(post.body),
    alternates: { canonical: `/blog/${encodeURIComponent(post.slug)}` },
    openGraph: {
      type: "article",
      url: `/blog/${encodeURIComponent(post.slug)}`,
      title: post.title,
      description: post.excerpt ?? previewOf(post.body),
      // A page's own openGraph replaces the layout's whole object, image and all.
      images: [SITE_SHARE_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: post.title,
      description: post.excerpt ?? previewOf(post.body),
      images: [SITE_SHARE_IMAGE],
    },
  };
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await readPost(slug);
  if (!post) notFound();

  const published = post.publishedAt ?? post.updatedAt;

  return (
    <LegalShell
      eyebrow={post.author ? `Blog · ${post.author}` : "Blog"}
      title={post.title}
      updated={published.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      })}
    >
      {post.excerpt && (
        <p>
          <strong>{post.excerpt}</strong>
        </p>
      )}
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{post.body}</ReactMarkdown>
    </LegalShell>
  );
}
