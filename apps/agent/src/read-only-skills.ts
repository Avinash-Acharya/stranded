/**
 * The team's R2 skills, as a block the model can LOAD but never WRITE
 * (23 Sep 2026).
 *
 * `R2SkillProvider` has a `set()`, and the SDK treats every skill block whose
 * provider has one as writable (node_modules/agents/.../session/index.js:
 * `skill && !!config.provider.set`). That handed every instance, customer
 * instances included, a `set_context` tool that wrote into `teams/<teamId>/`.
 * The result was a permanent prompt injection: one customer, or one email the
 * agent read, could plant a "skill" that then appeared in the prompt of every
 * agent in the team, for every customer and for the builder.
 *
 * So the block is built from an object that has `get` and `load` and nothing
 * else. The SDK detects capabilities by duck typing, so leaving `set` off is
 * the whole fix. Skills are still written by a person, out of band.
 */
export interface SkillSource {
  get(): Promise<string | null>;
  load(key: string): Promise<string | null>;
}

export function readOnlySkills(inner: SkillSource): SkillSource {
  return {
    get: () => inner.get(),
    load: (key) => inner.load(key),
  };
}
