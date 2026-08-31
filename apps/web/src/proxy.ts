import { NextResponse, type NextRequest } from "next/server";
import { isFeedbackHost } from "@/lib/feedback";

/**
 * Host routing for the feedback board.
 *
 * The board lives at `feedback.stranded.page` - a subdomain, deliberately,
 * not `/feedback` on the app. It is a different thing with a different
 * audience: a place to file a bug or ask for a feature, which people link to
 * and share, and which should read as "the Stranded feedback board" rather
 * than as a page buried inside a signed-in app.
 *
 * It is still served by this same Worker, and that is not a compromise of the
 * subdomain decision - it is what makes it cheap. A third Worker would need a
 * second better-auth instance pointed at the same D1 and the same secret,
 * kept in sync by hand, to answer the one question the board asks: who is
 * this. The KB's rule is one Worker per concern (`web`, `agent`) precisely to
 * stop that kind of proliferation. So: one deployment, two hostnames, and the
 * rewrite below is the whole of the difference.
 *
 * Sharing a Worker is what makes the session work, too. better-auth's cookie
 * is set on `.stranded.page` (lib/auth.ts's crossSubDomainCookies), so
 * someone signed in to the app is already signed in on the board, with no
 * second login and no token passing. SameSite stays `lax`; a subdomain of the
 * same registrable domain is same-site, so the CSRF posture the rest of the
 * app relies on is unchanged.
 *
 * Two directions, so there is exactly one canonical URL for the board:
 *   - on the board's host, `/x` renders `/feedback/x`
 *   - on the app's host, `/feedback` redirects out to the board's host
 * The internal `/feedback` path stays reachable in local dev, where there is
 * no `feedback.localhost` to point at (see feedbackUrl).
 */
// Named `proxy`, in src/proxy.ts, because Next 16 renamed this convention:
// building with a `middleware` file warns that it is deprecated. The
// function must be the named `proxy` export (or a default) or Next rejects
// the file - see get-page-static-info.js's hasProxyExport check.
// `config.matcher` is unchanged. Route segment config is NOT allowed here:
// proxy always runs on the Node.js runtime.
export function proxy(request: NextRequest) {
  const url = new URL(request.url);
  const host = request.headers.get("host");

  if (isFeedbackHost(host)) {
    // Everything under /api stays where it is: the board's own endpoints
    // (/api/feedback/*) and better-auth's (/api/auth/*, which the sign-in
    // link needs) are the same handlers on either host. Only pages move.
    if (url.pathname.startsWith("/api/")) return NextResponse.next();
    if (url.pathname.startsWith("/feedback")) return NextResponse.next();
    const rewritten = new URL(request.url);
    rewritten.pathname = url.pathname === "/" ? "/feedback" : `/feedback${url.pathname}`;
    return NextResponse.rewrite(rewritten);
  }

  // On the app's own host the board has no path. Redirected rather than
  // 404'd so an old or hand-typed link still lands somewhere useful, and so
  // there is one address people share.
  if (url.pathname === "/feedback" || url.pathname.startsWith("/feedback/")) {
    const base = process.env.BETTER_AUTH_URL ?? url.origin;
    let hostname: string;
    try {
      hostname = new URL(base).hostname;
    } catch {
      return NextResponse.next();
    }
    // No subdomain to send them to in local dev - render it in place.
    if (hostname === "localhost" || hostname === "127.0.0.1" || !hostname.includes(".")) {
      return NextResponse.next();
    }
    const target = new URL(request.url);
    target.hostname = `feedback.${hostname}`;
    target.pathname = url.pathname.slice("/feedback".length) || "/";
    return NextResponse.redirect(target);
  }

  return NextResponse.next();
}

export const config = {
  // Static assets and Next's own internals never need host routing, and
  // matching them would put a Worker invocation in front of every image.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*[.].*).*)"],
};
