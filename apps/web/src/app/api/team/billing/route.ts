import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";
import { getBillingOverview } from "@/lib/billing";
import { describePrice } from "@/lib/pricing";
import { listWalletEntries } from "@/lib/wallet";

// THE BUILDER'S OWN BILL (21 Sep 2026) - Layer 1, what Stranded charges them.
//
// NOT `/api/team/agent/[name]/customers`, which is the other direction: who is
// paying the BUILDER, through the builder's own processor, money we never
// touch. Two pages that both say "billing" and share nothing.
//
// OWNER/ADMIN. A team member who can chat to an agent has no business with
// what the team is charged, the same line the customer list draws.
//
// SETTLES AS A SIDE EFFECT, which is the whole reason there is no cron
// anywhere near Layer 1 - see `getBillingOverview`. A GET that writes is
// worth flagging rather than hiding: what it writes is idempotent on the
// billing period, so this route is safe to call twice, in parallel, or on
// every render, and September is still charged exactly once.

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const [overview, entries] = await Promise.all([
    getBillingOverview(env, minted.teamId),
    listWalletEntries(env.DB, minted.teamId),
  ]);

  return Response.json({
    ...overview,
    price: describePrice(),
    // Whether the top-up button can do anything. The page needs to know
    // before it draws one - an enabled button that answers "not configured"
    // is worse than an honest explanation.
    topupAvailable: Boolean(env.DODO_API_KEY && env.DODO_TOPUP_PRODUCT_ID),
    entries: entries.map((entry) => ({
      id: entry.id,
      amountCents: entry.amountCents,
      kind: entry.kind,
      note: entry.note,
      occurredAt: entry.occurredAt?.toISOString() ?? null,
    })),
  });
}
