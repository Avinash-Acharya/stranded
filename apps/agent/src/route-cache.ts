/**
 * A short-lived, per-isolate memo in front of PlatformDO's route lookups
 * (23 Sep 2026).
 *
 * PlatformDO is ONE object for the whole platform, and before this every
 * inbound Slack event and every inbound email from every tenant made an RPC to
 * it. A single Durable Object handles on the order of a thousand requests a
 * second, so that was a platform-wide ceiling on two triggers at once.
 *
 * Only HITS are cached. A miss is never remembered, so a route created a
 * moment ago is found straight away; and caching misses would not help against
 * a flood of made-up tokens anyway, since every one is new. The cost is that
 * a route deleted or rotated keeps resolving on a warm isolate for up to
 * `ttlMs`. That is safe for Slack, because every delivery is still checked
 * against the definition's CURRENT signing secret. For email it means a
 * rotated address still delivers for up to a minute, which is acceptable next
 * to taking the platform down.
 */
export interface RouteCache<T> {
  get(key: string, load: () => Promise<T | null>): Promise<T | null>;
}

export function createRouteCache<T>(ttlMs: number, maxEntries = 5000, now = () => Date.now()): RouteCache<T> {
  const entries = new Map<string, { value: T; at: number }>();
  return {
    async get(key, load) {
      const hit = entries.get(key);
      if (hit && now() - hit.at < ttlMs) return hit.value;
      const value = await load();
      if (value === null) {
        entries.delete(key);
        return null;
      }
      if (entries.size >= maxEntries) entries.delete(entries.keys().next().value as string);
      entries.set(key, { value, at: now() });
      return value;
    },
  };
}
