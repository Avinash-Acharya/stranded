import { SignJWT } from "jose";

/**
 * Raise a notification from the agent Worker (23 Sep 2026).
 *
 * `agent` does not read D1, so it cannot know a team's owners or the Google
 * account behind a customer id. It names the TEAM and the event and posts it
 * to `web` over the WEB service binding; `web`'s /api/internal/notify resolves
 * the people and decides whether it is critical enough to email.
 *
 * The token is typed `agent_notify` and lives for a minute, so neither a chat
 * token nor an old one can be replayed at that route.
 *
 * NEVER THROWS. A notification is a side effect of something else - a refused
 * turn, a failed run - and it must not turn into a second failure.
 */
export interface AgentNotification {
  audience: "builder" | "end_user";
  endUserId?: string;
  kind: "out_of_credit" | "run_failed" | "approval_waiting" | "connection_expired";
  title: string;
  body?: string;
  href?: string;
  /** Collapses repeats: the same key for the same people is one notification. */
  dedupeKey?: string;
}

export async function notifyWeb(
  env: { WEB?: Fetcher; AGENT_TOKEN_SECRET: string },
  teamId: string,
  notification: AgentNotification,
): Promise<void> {
  if (!env.WEB) return;
  try {
    const token = await webToken(env, teamId, "agent_notify");
    await env.WEB.fetch("https://web/api/internal/notify", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(notification),
      signal: AbortSignal.timeout(5000),
    });
  } catch (error) {
    console.warn("[notify] could not reach web", { kind: notification.kind, error: String(error) });
  }
}

/** A one-minute token for one internal `web` route, typed so a token minted
 *  for one route is refused by every other. */
function webToken(env: { AGENT_TOKEN_SECRET: string }, teamId: string, typ: string): Promise<string> {
  return new SignJWT({ typ, teamId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("stranded-agent")
    .setAudience("stranded-web")
    .setIssuedAt()
    .setExpirationTime("60s")
    .sign(new TextEncoder().encode(env.AGENT_TOKEN_SECRET));
}

/**
 * Read the team's wallet balance from D1, through `web` (23 Sep 2026).
 *
 * The spend gate works off a balance `web` pushes, and a push only happens on
 * a billing page view or a top-up. A team that had money but no recent push
 * was refused as "out of credit" while its billing page showed $45. So a
 * refusal is never made on the mirror alone: TeamDO asks here first. Null
 * when `web` cannot be reached - the caller keeps its mirror.
 */
export async function fetchWebCredit(
  env: { WEB?: Fetcher; AGENT_TOKEN_SECRET: string },
  teamId: string,
): Promise<number | null> {
  if (!env.WEB) return null;
  try {
    const token = await webToken(env, teamId, "agent_credit");
    const res = await env.WEB.fetch("https://web/api/internal/credit", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { balanceCents?: unknown };
    return typeof body.balanceCents === "number" ? body.balanceCents : null;
  } catch (error) {
    console.warn("[credit] could not reach web", { error: String(error) });
    return null;
  }
}

/** 'YYYY-MM-DD' UTC, for a dedupe key that means "once a day". */
export function utcDay(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * THE GO-LIVE DEADLINE's question to `web` (29 Sep 2026, owner: an agent not
 * live 7 days after it was made is deleted). TeamDO owns the clock; `web`
 * owns the answer, because "live" is `agent_listing` in D1 and so is the
 * cleanup a deletion needs. `warn` notifies the builder if the agent is still
 * not live; `expire` deletes it if it is still not live. Null when `web`
 * cannot be reached or answers with an error - the caller tries again later
 * and never deletes on a guess.
 */
export type GoLiveDeadlineOutcome = "live" | "warned" | "deleted" | "kept";

export async function askWebGoLiveDeadline(
  env: { WEB?: Fetcher; AGENT_TOKEN_SECRET: string },
  teamId: string,
  input: { agentName: string; primary: boolean; action: "warn" | "expire"; dueAt: number },
): Promise<GoLiveDeadlineOutcome | null> {
  if (!env.WEB) return null;
  try {
    const token = await webToken(env, teamId, "agent_go_live_deadline");
    const res = await env.WEB.fetch("https://web/api/internal/go-live-deadline", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { outcome?: GoLiveDeadlineOutcome };
    return body.outcome ?? null;
  } catch (error) {
    console.warn("[go-live-deadline] could not reach web", { error: String(error) });
    return null;
  }
}
