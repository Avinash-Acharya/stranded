import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";
import { agentGroupKey, capture as captureAnalytics, captureGroup } from "@/lib/analytics";
import { mintEndUserTeamToken } from "@/lib/end-user-token";
import { resolveTeamSlugById } from "@/lib/team-lookup";
import { selectDemoTurns, type TranscriptTurn } from "@/lib/listing-demo";
import { parseDisclosure, type AgentDisclosure } from "@/lib/disclosure";
import { getOwnListing, unpublishListing, upsertListing } from "@/lib/listings";
import { listPlans } from "@/lib/plans";
import { readAutoTopup } from "@/lib/auto-topup";
import { readMandate } from "@/lib/dodo";
import { fundedToGoLive, readWallet } from "@/lib/wallet";

// PUBLISHING AN AGENT (17 Sep 2026) - the write side of `agent_listing`, and
// the only route that may set `publishedAt`.
//
// THE UNUSUAL THING HERE IS THE TRANSCRIPT READ, and it is unusual on purpose.
// This is a builder-authenticated route, but the demo it publishes is fetched
// with an END-USER token for the same person against their own team. That is
// not a workaround: the only conversation anybody may publish is one they had
// themselves, on the customer path, with whatever accounts they ask their
// customers to connect actually connected - so reading it through the customer
// identity is what makes "this demo really happened, the way a buyer would see
// it" true by construction rather than by a rule somebody has to remember.
//
// `mintEndUserTeamToken`, NOT `mintEndUserToken`: the second one self-provisions
// an `end_user` row on first use, and a builder merely OPENING their Listing tab
// must not silently enroll them as a customer of themselves. They become one by
// actually going and using their agent, which is the step this is trying to make
// them take. Until they have, the tab says so and the picker is empty.

type RegistryAgent = {
  name: string;
  displayName: string;
  purpose: string | null;
};

type ListingCopy = {
  category: string | null;
  description: string | null;
  pricingNote: string | null;
};

/** The builder's own transcript with their own agent, or why there isn't one.
 *  A failure here is never fatal to the page - it is the difference between
 *  "pick a conversation" and "go and have one". */
async function readOwnTranscript(
  env: CloudflareEnv,
  headers: Headers,
  params: { teamSlug: string; agentName: string },
): Promise<{ turns: TranscriptTurn[]; error: string | null }> {
  const minted = await mintEndUserTeamToken(env, headers, { teamSlug: params.teamSlug });
  if (!minted.ok) {
    return {
      turns: [],
      error:
        "Open your agent the way a customer does and have a real conversation — that is what gets recorded here.",
    };
  }
  const res = await env.AGENT.fetch(
    `https://agent/api/end-user/transcript?agent=${encodeURIComponent(params.agentName)}`,
    { headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const body = (await res.json().catch(() => ({}))) as { turns?: TranscriptTurn[]; error?: string };
  if (!res.ok) return { turns: [], error: body.error ?? "Could not read that conversation." };
  return { turns: body.turns ?? [], error: null };
}

async function readRegistry(
  env: CloudflareEnv,
  token: string,
  name: string,
): Promise<{ agent: RegistryAgent | null; copy: ListingCopy }> {
  // Two reads rather than one because the answer is split: the registry list
  // carries the display name and the purpose, the config route carries the
  // listing copy. Both are cheap and this runs once, when somebody presses
  // Publish - not on a page load.
  const [agentsRes, configRes] = await Promise.all([
    env.AGENT.fetch("https://agent/api/team/agents", {
      headers: { Authorization: `Bearer ${token}` },
    }),
    env.AGENT.fetch(`https://agent/api/team/agent/${encodeURIComponent(name)}/config`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
  ]);
  const agents = (await agentsRes.json().catch(() => ({}))) as { agents?: RegistryAgent[] };
  const config = (await configRes.json().catch(() => ({}))) as Partial<ListingCopy>;
  return {
    agent: agents.agents?.find((a) => a.name === name) ?? null,
    copy: {
      category: config.category ?? null,
      description: config.description ?? null,
      pricingNote: config.pricingNote ?? null,
    },
  };
}

/**
 * The machine-generated half of the listing, read off the agent Worker.
 *
 * SNAPSHOTTED AT PUBLISH, not read live by the public page, for the reason
 * `/<team>/<agent>` was changed to stop opening a WebSocket for passers-by: a
 * live read would wake this team's Durable Objects on every visit. The cost
 * is that a listing's capability list is as old as its last publish, which is
 * the same trade the demo transcript already makes and is dated on the page
 * in the same way.
 *
 * A FAILURE IS NEVER FATAL TO PUBLISHING. If the agent Worker cannot be
 * reached, the listing goes out without this section rather than not at all -
 * and the page renders the absence as "not captured" instead of inventing an
 * agent that reaches nothing, which is the one wrong thing it could say.
 */
async function readDisclosure(
  env: CloudflareEnv,
  token: string,
  name: string,
): Promise<{ instructions: string | null; disclosure: AgentDisclosure | null }> {
  try {
    const res = await env.AGENT.fetch(
      `https://agent/api/team/agent/${encodeURIComponent(name)}/disclosure`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!res.ok) return { instructions: null, disclosure: null };
    const body = (await res.json()) as { instructions?: unknown; disclosure?: unknown };
    return {
      instructions: typeof body.instructions === "string" ? body.instructions : null,
      // Through the same parser the read path uses, so a shape this route
      // never anticipated is dropped here rather than stored and thrown on by
      // a public page.
      disclosure: parseDisclosure(
        body.disclosure === undefined ? null : JSON.stringify(body.disclosure),
      ),
    };
  } catch {
    return { instructions: null, disclosure: null };
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });

  const { name } = await params;
  // `?status`: just "is it live", for the dashboard's go-live banner on every
  // agent page - without waking the agent for a transcript.
  if (new URL(request.url).searchParams.has("status")) {
    const own = await getOwnListing(env.DB, { organizationId: minted.teamId, agentName: name });
    return Response.json({ published: Boolean(own?.publishedAt) });
  }
  const slug = await resolveTeamSlugById(env.DB, minted.teamId);
  if (!slug) return Response.json({ error: "This team has no public address." }, { status: 400 });

  const [listing, transcript, plans] = await Promise.all([
    getOwnListing(env.DB, { organizationId: minted.teamId, agentName: name }),
    readOwnTranscript(env, request.headers, { teamSlug: slug, agentName: name }),
    listPlans(env.DB, { organizationId: minted.teamId, agentName: name }),
  ]);

  return Response.json({
    teamSlug: slug,
    listing,
    transcript: transcript.turns,
    transcriptError: transcript.error,
    // Just the count: the checklist on this tab needs to know whether the cost
    // question has been answered somewhere, and the answer itself lives on the
    // Pricing tab. Sending the tiers here too would be two pages owning one
    // piece of state.
    planCount: plans.length,
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });
  // Publishing is the most public thing a team can do, so it takes the same
  // role as creating and deleting an agent. Defense in depth only for the
  // reads below, but this route's write is entirely in D1 - which the agent
  // Worker never sees - so here it IS the enforcement point.
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { name } = await params;
  const body = (await request.json().catch(() => ({}))) as {
    published?: boolean;
    draft?: boolean;
    demoMessageIds?: string[];
    /** The go-live checkout's subscription, straight off Dodo's return URL. */
    subscriptionId?: string;
  };

  if (body.published === false) {
    await unpublishListing(env.DB, { organizationId: minted.teamId, agentName: name });
    await captureAnalytics(env, "stranded-web", {
      event: "agent_unpublished",
      distinctId: `org_${minted.teamId}`,
      teamId: minted.teamId,
      agentName: name,
    });
    return Response.json({ ok: true, published: false });
  }

  const slug = await resolveTeamSlugById(env.DB, minted.teamId);
  if (!slug) return Response.json({ error: "This team has no public address." }, { status: 400 });

  const { agent, copy } = await readRegistry(env, minted.token, name);
  if (!agent) {
    return Response.json({ error: `unknown or unavailable agent '${name}'` }, { status: 404 });
  }

  // The copy gate, server-side rather than only in the form's checklist. A
  // listing missing any of these is a card with a name on it, and a directory
  // of those is worse than an empty one.
  //
  // NOT APPLIED TO A DRAFT. A draft exists so a builder can look at the real
  // page before anyone else can, which is most useful precisely while it is
  // still incomplete - refusing to save one until it is finished would make
  // the preview available only once it was no longer needed.
  //
  // A DECLARED PLAN SATISFIES THE COST REQUIREMENT. The free-text note and the
  // Pricing tab answer the same question - "what does this cost" - and asking
  // for both would mean a builder who has set out real tiers still being told
  // their listing is incomplete until they wrote a sentence restating them.
  // The note stays useful for the things a tier cannot say ("first month on
  // us"), which is why it is an alternative rather than a replacement.
  const plans = await listPlans(env.DB, { organizationId: minted.teamId, agentName: name });
  const disclosed = await readDisclosure(env, minted.token, name);
  const missing: string[] = [];
  // A JOB, too (25 Sep 2026): setup could end with none, and a listed agent
  // with empty instructions is a blank assistant on the builder's key. Only a
  // read that came back empty counts - an unreachable agent is not evidence.
  if (disclosed.instructions !== null && !disclosed.instructions.trim()) {
    missing.push("a job - instructions on the Settings tab");
  }
  if (!copy.category?.trim()) missing.push("a category");
  if (!copy.description?.trim()) missing.push("a description");
  if (!copy.pricingNote?.trim() && plans.length === 0) {
    missing.push("a price - either a tier on the Pricing tab, or a note on what it costs");
  }
  if (!body.draft && missing.length > 0) {
    return Response.json(
      { error: `Still needs ${missing.join(", ")} before it can be listed.` },
      { status: 400 },
    );
  }

  const existing = await getOwnListing(env.DB, { organizationId: minted.teamId, agentName: name });

  // STRANDED'S BILL IS PAID AT GO LIVE (owner, 28 Sep 2026; it was a wall at
  // the end of the setup chat until then). Checked here and not only on the
  // go-live page, because the Listing tab publishes too. After the copy gate,
  // so a listing that cannot go live says so before anybody pays. Only a
  // FIRST listing: a live agent updating its copy is not going live. What
  // counts as paid is `fundedToGoLive`. Off where Dodo is not configured,
  // like the rest of billing.
  if (!body.draft && !existing?.publishedAt && env.DODO_API_KEY && env.DODO_MANDATE_PRODUCT_ID) {
    const [mandate, wallet, checkout] = await Promise.all([
      readAutoTopup(env.DB, minted.teamId),
      readWallet(env.DB, minted.teamId),
      typeof body.subscriptionId === "string" && body.subscriptionId
        ? readMandate(env, body.subscriptionId)
        : null,
    ]);
    const funded = fundedToGoLive({
      organizationId: minted.teamId,
      mandateId: mandate?.subscriptionId,
      balanceCents: wallet.balanceCents,
      checkout,
    });
    if (!funded) {
      return Response.json(
        { error: "Add $20 to your Stranded wallet to go live.", needsPayment: true },
        { status: 402 },
      );
    }
  }

  // A DEMO IS OPTIONAL, AND STOPPED BEING A CONDITION OF PUBLISHING
  // (21 Sep 2026). It used to be required, which was defensible while
  // publishing was a decision somebody made after using their own agent. It
  // is not, now that every agent gets listed at the end of onboarding: at
  // that moment there is no conversation to record, because the builder has
  // not been a customer of themselves yet, and refusing to publish would
  // make the mandatory step impossible to complete.
  //
  // WHAT DID NOT CHANGE IS THE RULE THAT MATTERS: ids in, text out. The
  // browser still never supplies a word of a demo. A listing with none simply
  // omits that band on the public page, which is honest - "no recorded
  // conversation" is a true and readable state, and the Listing tab keeps
  // asking for one.
  //
  // NO IDS AT ALL MEANS "KEEP THE DEMO", not "no demo" (26 Sep 2026). The
  // go-live banner publishes with no selection, and until this it silently
  // wiped a demo the builder had picked on the Listing tab. An empty list is
  // still an explicit "none".
  let demo = existing?.demo ?? [];
  if (body.demoMessageIds !== undefined) {
    const transcript = await readOwnTranscript(env, request.headers, {
      teamSlug: slug,
      agentName: name,
    });
    const selection = selectDemoTurns(transcript.turns, body.demoMessageIds);
    if (!selection.ok && body.demoMessageIds.length > 0) {
      // Only an ACTIVE selection can fail now: somebody picked messages and the
      // pick did not survive the re-read. Silently publishing without the demo
      // they chose would be the one wrong answer here.
      return Response.json({ error: selection.error }, { status: 400 });
    }
    demo = selection.ok ? selection.turns : [];
  }

  const wasLive = Boolean(existing?.publishedAt);
  await upsertListing(env.DB, {
    organizationId: minted.teamId,
    agentName: name,
    displayName: agent.displayName || name,
    category: copy.category,
    summary: copy.description,
    // Neither the instructions nor their first line (`purpose`) goes into the
    // public snapshot any more (owner, 30 Sep 2026): customers are not shown
    // them, and a public table should not hold what no page may show.
    purpose: null,
    pricingNote: copy.pricingNote,
    demo,
    instructions: null,
    disclosure: disclosed.disclosure,
    publishedAt: body.draft ? null : new Date(),
  });

  // The last step of onboarding: the agent is in the directory and a
  // customer can find it. `agent_went_live` is the bottom of the funnel.
  if (!body.draft) {
    await captureAnalytics(env, "stranded-web", {
      event: "agent_went_live",
      distinctId: `org_${minted.teamId}`,
      teamId: minted.teamId,
      agentName: name,
      properties: { category: copy.category, demoTurns: demo.length, firstTime: !wasLive },
    });
    await captureGroup(env, "stranded-web", `org_${minted.teamId}`, { type: "agent", key: agentGroupKey(minted.teamId, name) }, {
      teamSlug: slug,
      category: copy.category,
      listed: true,
    });
  }
  return Response.json({ ok: true, published: !body.draft, teamSlug: slug });
}
