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
    const token = await new SignJWT({ typ: "agent_notify", teamId })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer("stranded-agent")
      .setAudience("stranded-web")
      .setIssuedAt()
      .setExpirationTime("60s")
      .sign(new TextEncoder().encode(env.AGENT_TOKEN_SECRET));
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

/** 'YYYY-MM-DD' UTC, for a dedupe key that means "once a day". */
export function utcDay(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}
