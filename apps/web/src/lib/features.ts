/**
 * IS THE DIRECTORY LINKED FROM ANYWHERE (owner, 30 Sep 2026: off).
 *
 * Stranded is filling the supply side - builders sharing their own links -
 * and a directory reachable from every page sends a builder's customers off
 * to browse other people's agents. So while this is false nothing links to
 * `/directory`: not the landing nav or footer, not the customer dashboard,
 * not the 404 page, not docs or FAQ. The page itself still answers at its
 * address, so "published to our public directory" in `/terms` stays true,
 * but it leaves the sitemap and asks crawlers not to index it.
 *
 * Flip to true to put every one of those links back at once.
 */
export const DIRECTORY_LINKED = false;
