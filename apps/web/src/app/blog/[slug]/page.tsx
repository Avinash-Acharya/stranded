import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { LegalShell } from "@/components/legal/legal-shell";
import { previewOf, readPublishedPost, type BlogPost } from "@/lib/blog";
import { SITE_SHARE_IMAGE } from "@/lib/share-copy";
import { LEGAL_CONFIG } from "@/lib/legal-config";
import { serializeJsonLd } from "@/components/directory/listing-jsonld";

// A POST'S SHARE CARD (27-28 Sep 2026). No cover-image column: a post names
// its card in an HTML comment, `<!-- card: /blog/x-card.png -->`, which the
// renderer drops (`skipHtml`), so it is visible to nobody. Without one, the
// first image is the card, and without an image, the site card. A 1200x630
// card is worth naming: a tall infographic is cropped to its middle by every
// platform that unfurls it. Only site-relative paths count - a hotlinked
// image is somebody else's to move.
function coverOf(post: BlogPost): string | null {
  return (
    post.body.match(/<!--\s*card:\s*(\/[^\s>]+)\s*-->/)?.[1] ??
    firstImageOf(post.body)?.split("#")[0] ??
    null
  );
}

function firstImageOf(body: string): string | null {
  return body.match(/!\[[^\]]*\]\((\/[^)\s]+)\)/)?.[1] ?? null;
}

// AN IMAGE'S SIZE RIDES IN ITS URL FRAGMENT, `/blog/x.webp#1200x2010`. The
// fragment never reaches the server, and without width and height the
// browser cannot reserve the space, so the text below jumps when the image
// arrives (Lighthouse measured 0.156 CLS on the first post). The first image
// is the page's largest paint and is fetched first; the rest wait until
// they are near the viewport.
function markdownImage(firstSrc: string | null) {
  return function MarkdownImage({ src, alt }: { src?: string | Blob; alt?: string }) {
    if (typeof src !== "string") return null;
    const [path, size] = src.split("#");
    const [width, height] = (size?.match(/^(\d+)x(\d+)$/) ?? []).slice(1).map(Number);
    const first = src === firstSrc;
    return (
      // eslint-disable-next-line @next/next/no-img-element -- markdown images are static files, sized above
      <img
        src={path}
        alt={alt ?? ""}
        width={width}
        height={height}
        loading={first ? "eager" : "lazy"}
        fetchPriority={first ? "high" : "auto"}
        decoding="async"
      />
    );
  };
}

export const dynamic = "force-dynamic";

// THE BODY IS RENDERED WITH ONE CUSTOM COMPONENT, the image above, on purpose. It sits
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
  const cover = coverOf(post);
  const image = cover ? { url: cover, alt: post.title } : SITE_SHARE_IMAGE;
  return {
    title: `${post.title} — Stranded`,
    description: post.excerpt ?? previewOf(post.body),
    alternates: { canonical: `/blog/${encodeURIComponent(post.slug)}` },
    openGraph: {
      type: "article",
      publishedTime: post.publishedAt?.toISOString(),
      modifiedTime: post.updatedAt.toISOString(),
      url: `/blog/${encodeURIComponent(post.slug)}`,
      title: post.title,
      description: post.excerpt ?? previewOf(post.body),
      // A page's own openGraph replaces the layout's whole object, image and all.
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: post.title,
      description: post.excerpt ?? previewOf(post.body),
      images: [image],
    },
  };
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await readPost(slug);
  if (!post) notFound();

  const published = post.publishedAt ?? post.updatedAt;
  const base = LEGAL_CONFIG.siteUrl;
  const url = `${base}/blog/${encodeURIComponent(post.slug)}`;
  const cover = coverOf(post);
  // Every field is on the page too: headline, dates, byline, the image.
  const graph = [
    {
      "@type": "BlogPosting",
      "@id": `${url}#post`,
      mainEntityOfPage: url,
      headline: post.title,
      description: post.excerpt ?? previewOf(post.body),
      datePublished: published.toISOString(),
      dateModified: post.updatedAt.toISOString(),
      author: post.author
        ? { "@type": "Person", name: post.author }
        : { "@id": `${base}/#org` },
      publisher: { "@id": `${base}/#org`, "@type": "Organization", name: "Stranded", logo: `${base}/icon.svg` },
      ...(cover ? { image: `${base}${cover}` } : {}),
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Stranded", item: base },
        { "@type": "ListItem", position: 2, name: "Blog", item: `${base}/blog` },
        { "@type": "ListItem", position: 3, name: post.title, item: url },
      ],
    },
  ];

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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd({ "@context": "https://schema.org", "@graph": graph }),
        }}
      />
      {post.excerpt && (
        <p>
          <strong>{post.excerpt}</strong>
        </p>
      )}
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{ img: markdownImage(firstImageOf(post.body)) }}
      >
        {post.body}
      </ReactMarkdown>
    </LegalShell>
  );
}
