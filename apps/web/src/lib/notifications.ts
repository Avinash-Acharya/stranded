import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";
import { capture as captureAnalytics, emailErrorCode } from "./analytics";
import { renderEmail } from "./email";

// NOTIFICATIONS (23 Sep 2026): in-app for everything, email for the little
// that cannot wait.
//
// EMAIL IS FOR WHAT STOPS WORK OR PARKS MONEY, and nothing else. The owner's
// rule: renewals and receipts come from the builder's own processor, so we do
// not send those. `CRITICAL_KINDS` is the whole list, and a kind not on it is
// never emailed, whatever the caller passes.
//
// DEDUPED PER PERSON. A caller that may fire repeatedly (an agent reporting
// "out of credit" on every refused turn) passes a `dedupeKey` naming the event
// and the day; the unique index turns the second one into a no-op, and only a
// row that was actually inserted is emailed.

export type NotificationKind =
  | "out_of_credit"
  | "unmatched_payment"
  | "meter_push_failed"
  | "new_review"
  | "review_reply"
  | "run_failed"
  | "approval_waiting"
  | "connection_expired"
  // go-live-deadline.ts. The warning is emailed: it is two days before we
  // delete somebody's work, and the bell is only seen by someone who comes back.
  | "agent_expiring"
  | "agent_expired";

export const CRITICAL_KINDS: ReadonlySet<NotificationKind> = new Set([
  "out_of_credit",
  "unmatched_payment",
  "agent_expiring",
]);

export interface NotificationInput {
  kind: NotificationKind;
  title: string;
  body?: string | null;
  /** A path on this site, never an absolute URL. */
  href?: string | null;
  dedupeKey?: string | null;
}

/** Owners and admins of a team - the people a builder-side event is for. */
export async function builderRecipients(d1: D1Database, organizationId: string): Promise<string[]> {
  const rows = await drizzle(d1, { schema })
    .select({ userId: schema.member.userId, role: schema.member.role })
    .from(schema.member)
    .where(eq(schema.member.organizationId, organizationId));
  return rows.filter((r) => /\b(owner|admin)\b/.test(r.role)).map((r) => r.userId);
}

/** The Google account behind one customer id, scoped to the team it belongs
 *  to so an id from another team resolves to nobody. */
export async function endUserRecipient(
  d1: D1Database,
  params: { organizationId: string; endUserId: string },
): Promise<string | null> {
  const [row] = await drizzle(d1, { schema })
    .select({ userId: schema.endUser.userId })
    .from(schema.endUser)
    .where(
      and(
        eq(schema.endUser.id, params.endUserId),
        eq(schema.endUser.organizationId, params.organizationId),
      ),
    )
    .limit(1);
  return row?.userId ?? null;
}

/** Only a site-relative path may ride on a notification - a caller-supplied
 *  absolute URL would turn the bell into a phishing link. */
export function safeHref(href: string | null | undefined): string | null {
  if (!href || !href.startsWith("/") || href.startsWith("//")) return null;
  return href;
}

export async function notify(
  env: CloudflareEnv,
  userIds: string[],
  input: NotificationInput,
): Promise<void> {
  if (userIds.length === 0) return;
  const db = drizzle(env.DB, { schema });
  const href = safeHref(input.href);
  const critical = CRITICAL_KINDS.has(input.kind);
  const inserted = await db
    .insert(schema.notification)
    .values(
      userIds.map((userId) => ({
        id: crypto.randomUUID(),
        userId,
        kind: input.kind,
        title: input.title.slice(0, 200),
        body: input.body?.slice(0, 1000) ?? null,
        href,
        critical,
        dedupeKey: input.dedupeKey ?? null,
      })),
    )
    .onConflictDoNothing()
    .returning({ userId: schema.notification.userId });

  if (!critical || inserted.length === 0 || !env.EMAIL || !env.NOTIFY_FROM) return;
  const people = await db
    .select({ id: schema.user.id, email: schema.user.email })
    .from(schema.user)
    .where(inArray(schema.user.id, inserted.map((r) => r.userId)));
  const link = href ? `${env.BETTER_AUTH_URL}${href}` : env.BETTER_AUTH_URL;
  const mail = renderEmail(env.BETTER_AUTH_URL, {
    heading: input.title,
    lines: [input.body ?? ""],
    action: { label: "Open Stranded", url: link },
    reason: "You got this because it needs your attention. Everything else stays in the app's notifications.",
  });
  for (const person of people) {
    // One recipient per message, so no builder ever sees another's address.
    // A failed send must not fail the event that caused it - the in-app row
    // is already written.
    await env.EMAIL.send({
      from: { email: env.NOTIFY_FROM, name: "Stranded" },
      to: person.email,
      subject: input.title,
      ...mail,
    }).then(
      () => captureAnalytics(env, "stranded-web", { event: "email_sent", distinctId: person.id, properties: { kind: input.kind, ok: true } }),
      (error: unknown) => {
        console.error("[notify] email failed", { kind: input.kind, error: String(error) });
        return captureAnalytics(env, "stranded-web", {
          event: "email_sent",
          distinctId: person.id,
          properties: { kind: input.kind, ok: false, error: emailErrorCode(error) },
        });
      },
    );
  }
}

export async function listNotifications(d1: D1Database, userId: string, limit = 30) {
  const db = drizzle(d1, { schema });
  const items = await db
    .select({
      id: schema.notification.id,
      kind: schema.notification.kind,
      title: schema.notification.title,
      body: schema.notification.body,
      href: schema.notification.href,
      critical: schema.notification.critical,
      createdAt: schema.notification.createdAt,
      readAt: schema.notification.readAt,
    })
    .from(schema.notification)
    .where(eq(schema.notification.userId, userId))
    .orderBy(desc(schema.notification.createdAt))
    .limit(limit);
  return { items, unread: items.filter((i) => i.readAt === null).length };
}

export async function markRead(d1: D1Database, userId: string, ids: string[] | "all"): Promise<void> {
  const db = drizzle(d1, { schema });
  const now = new Date();
  await db
    .update(schema.notification)
    .set({ readAt: now })
    .where(
      and(
        eq(schema.notification.userId, userId),
        isNull(schema.notification.readAt),
        ...(ids === "all" ? [] : [inArray(schema.notification.id, ids.slice(0, 100))]),
      ),
    );
}
