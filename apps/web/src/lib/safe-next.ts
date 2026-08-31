/**
 * The one definition of "a `?next=` value this app is willing to redirect to."
 *
 * `next` comes straight off the URL, so honouring it unchecked is an open
 * redirect. It used to be checked inline, identically, in both
 * login-client.tsx and signup-client.tsx - two copies of a security rule is
 * one copy too many, since only one of them would ever have been fixed.
 *
 * The old check was `startsWith("/") && !startsWith("//")`, which misses the
 * backslash variants: browsers normalise a backslash to a forward slash in
 * URLs, so `/\evil.example` is treated as protocol-relative and leaves the
 * origin while passing a naive `//` test. The percent-encoded forms (`%2f`,
 * `%5c`) do the same once decoded.
 *
 * This mirrors better-auth's own rule for relative callback URLs
 * (`matchesOriginPattern`, node_modules/better-auth/dist/auth/
 * trusted-origins.mjs), deliberately: better-auth validates `callbackURL`
 * server-side and rejects anything this would let through, so a mismatch
 * between the two only means users hit an opaque FORBIDDEN instead of a
 * clean fallback to "/org". This is the first line, not the only one.
 *
 * Written as explicit steps rather than one dense pattern, and with no
 * backslash escapes anywhere: the first version of this file expressed the
 * rule as a single regex whose escaped backslash was silently corrupted in
 * transit, leaving a pattern that still compiled, still looked right, and no
 * longer rejected `/\evil.example`. A wrong security regex does not announce
 * itself - only the test did.
 */
const BACKSLASH = String.fromCharCode(92);

// Deliberately no backslash escapes: `-` sits last so it is a literal, and
// every other character is spelled out.
const ALLOWED_PATH = /^[A-Za-z0-9_.+/@-]*$/;
const ALLOWED_QUERY = /^[A-Za-z0-9_.+/=&%@-]*$/;

export function safeNext(raw: string | null): string | null {
  if (!raw) return null;
  // Must be relative: a leading "/" and nothing that could be read as the
  // start of an authority.
  if (raw[0] !== "/") return null;

  const afterSlash = raw.slice(1).toLowerCase();
  if (
    afterSlash.startsWith("/") ||
    afterSlash.startsWith(BACKSLASH) ||
    afterSlash.startsWith("%2f") ||
    afterSlash.startsWith("%5c")
  ) {
    return null;
  }

  // Split once on the first "?" - a fragment, a second "?", or anything
  // outside the two character sets below is refused rather than sanitised.
  const queryStart = raw.indexOf("?");
  const path = queryStart === -1 ? raw : raw.slice(0, queryStart);
  const query = queryStart === -1 ? "" : raw.slice(queryStart + 1);
  if (!ALLOWED_PATH.test(path)) return null;
  if (!ALLOWED_QUERY.test(query)) return null;

  return raw;
}
