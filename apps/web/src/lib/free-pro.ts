/**
 * The comped-Pro offer, as the landing page and the Terms both state it.
 *
 * One module because two surfaces say it: `ThreeLinesSection` (the strip
 * under the pricing argument) and `/terms` §3. A date quoted in two places
 * and maintained in two places is the shape of every stale claim this repo
 * has written a post-mortem about.
 *
 * **Nothing enforces this date and nothing can.** There is no billing: no
 * checkout, no Dodo integration, no webhook - the processor is named in the
 * Terms and the privacy policy as *not active today* and that is the whole
 * of it. `DEFAULT_PLAN` is `"pro"` in plan.ts and every account created after
 * this date will still be comped Pro until somebody changes that constant.
 * So the date is a commitment to review the offer, not a switch that flips,
 * and the two surfaces word it accordingly - the landing page says the offer
 * runs to it, the Terms say the Service is free *at least through* it, which
 * is a floor rather than a cliff. Do not reword the Terms into a promise to
 * start charging on the 1st: we could not do it if we wanted to.
 *
 * The numbers are duplicated from `PLAN_LIMITS.pro` rather than imported,
 * and that is deliberate: plan.ts imports drizzle at module scope, so an
 * import of it from a landing-page client component drags an ORM into the
 * marketing bundle. free-pro.test.ts asserts the two agree, which is the
 * same trade feedback.ts makes with BOARD_SUBDOMAIN_APP_HOST.
 *
 * Three spellings of one date, none of them computed at render time.
 * `toLocaleDateString` formats against the runtime's locale and time zone, so
 * a statically rendered page can produce one string on the Worker and a
 * different one in the reader's browser - a hydration mismatch that only
 * appears for people outside your own locale. The test keeps the three
 * honest instead.
 */
export const FREE_PRO = {
  /** The tier every account is created on today (plan.ts's DEFAULT_PLAN). */
  tier: "Pro",
  /** Active agents per team. Archiving one frees the slot. */
  maxAgents: 5,
  /** People per team - accepted members plus live pending invitations. */
  maxMembers: 10,
  /** The date the offer runs to, and the one thing to edit when it moves. */
  untilIso: "2026-09-30",
  /** Prose, for the Terms and the landing strip. */
  until: "30 September 2026",
  /** The same date where the line is a mono footnote and space is tight. */
  untilShort: "30 Sep 2026",
} as const;
