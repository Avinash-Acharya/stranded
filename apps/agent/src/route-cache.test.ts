import { describe, expect, it } from "vitest";
import { createRouteCache } from "./route-cache";

describe("createRouteCache", () => {
  it("serves a hit from memory until the ttl, and never remembers a miss", async () => {
    let t = 0;
    let calls = 0;
    const cache = createRouteCache<string>(1000, 10, () => t);
    const load = async () => (++calls, "route");
    await cache.get("a", load);
    await cache.get("a", load);
    expect(calls).toBe(1);
    t = 1001;
    await cache.get("a", load);
    expect(calls).toBe(2);
    let misses = 0;
    await cache.get("b", async () => (++misses, null));
    await cache.get("b", async () => (++misses, null));
    expect(misses).toBe(2);
  });
});
