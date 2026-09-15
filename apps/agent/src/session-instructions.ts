/**
 * When a session's cached system prompt has to be rebuilt because this
 * agent's instructions changed underneath it.
 *
 * ITS OWN MODULE BECAUSE THE INLINE VERSION OF THIS DECISION WAS WRONG FOR
 * WEEKS AND NOTHING COULD CATCH IT (15 Sep 2026). `server.ts` has no unit
 * tests - the DO class needs a live Durable Object - so a three-line guard
 * living inside `syncSessionInstructions` was only ever going to be checked by
 * a human reading it, and the one who read it wrote a comment asserting the
 * opposite of what the SDK does. The rules are small enough to state and
 * therefore small enough to test; the caller keeps the I/O.
 *
 * THE BUG THIS ENCODES A FIX FOR. The old guard was:
 *
 *     if (this._sessionInstructions === undefined) return;   // nothing to resync
 *
 * whose comment justified it as "the session has not loaded its blocks yet,
 * in which case whatever load() reads will be current by definition". That is
 * true only if blocks are loaded once per wake. They are not.
 * `withCachedPrompt()` stores the rendered prompt in DO SQLite
 * (`cf_agents_context_blocks`), and `ContextBlocks.freezeSystemPrompt()`
 * returns that stored value WITHOUT calling `load()`. The field is written
 * only by the `instructions` provider's `get()`, which only `load()` calls -
 * so from the second wake onward the field is permanently `undefined`, the
 * guard returns every time, and no edit ever reaches the model again. Not a
 * one-turn lag: the prompt freezes at whatever was live when it was first
 * rendered, for the life of the Durable Object, on the builder's own chat as
 * well as every end user's.
 *
 * So "unknown" must mean REBUILD, never SKIP. That is rule 2 below, and it is
 * the whole fix.
 */

export type PromptRebuildInput = {
  /**
   * The instructions text the currently-cached prompt was rendered from, or
   * `null` when that is not recorded - which means either a Durable Object
   * whose prompt was cached before this bookkeeping existed, or a write that
   * failed. Both are "unknown", and unknown is not "unchanged".
   */
  builtFrom: string | null;
  /** What the instructions block should say right now. */
  current: string;
  /**
   * Whether this instance's config was actually resolved on this wake. False
   * only on an end-user instance whose fetch of the definition's profile
   * failed: `refreshDefinitionProfile()` swallows that error by design, so
   * `current` would be the empty string for a reason that has nothing to do
   * with the builder clearing their instructions.
   */
  definitionResolved: boolean;
};

export function shouldRebuildPrompt(input: PromptRebuildInput): boolean {
  // Rule 1. Never rebuild from a config we could not read. The cached prompt
  // is durable, so writing "" into it on a transient RPC failure is not a
  // degraded turn - it is a degraded agent until something changes again.
  if (!input.definitionResolved) return false;
  // Rule 2. Unknown provenance rebuilds. Costs one extra render per Durable
  // Object, once, and is what unsticks every agent frozen by the old guard.
  if (input.builtFrom === null) return true;
  // Rule 3. The ordinary case: rebuild only on an actual change, so a
  // steady-state turn never invalidates the customer's prompt-cache prefix
  // (Global Constraint 4).
  return input.builtFrom !== input.current;
}
