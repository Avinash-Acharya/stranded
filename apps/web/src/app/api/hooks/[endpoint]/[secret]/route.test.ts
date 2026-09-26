import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { upsertEndUser } from "@/lib/end-user";
import { readBalance } from "@/lib/entitlements";
import { checkoutHref, replacePlans, type AgentPlan } from "@/lib/plans";
import { createEndpoint, saveSigningSecret } from "@/lib/processor";

// A BUILDER'S CUSTOMER PAYING THE BUILDER, END TO END (24 Sep 2026).
//
// Nobody on this team can open a Stripe account to watch this happen, so this
// is the proof it works: the customer's real checkout link, a Stripe event
// signed exactly the way Stripe signs one, the real webhook route, the real
// ledger on real SQLite built from the real migrations, and the exact request
// that reaches the agent Worker's meter. Only the edges are stubbed - the
// Cloudflare context, the agent Worker (a recorder) and notifications.
//
// D1 IS SQLite, which is why this is not the "faked convincingly enough to be
// misleading" D1 that vitest.config.ts warns about: every statement drizzle
// writes runs against the same engine and the same schema production has.
//
// The Stripe payloads follow Stripe's API reference: a checkout session
// carries `client_reference_id`, `payment_status` and `amount_total`; a
// renewal invoice carries `billing_reason: subscription_cycle`, its
// subscription under `parent.subscription_details`, and its SERVICE period on
// the line item - the invoice's own period_start/period_end describe the
// month that just ended.

const MIGRATIONS = path.resolve(__dirname, "../../../../../../migrations");
const WEBHOOK_KEY = Buffer.alloc(32, 7).toString("base64");
const SIGNING_SECRET = "whsec_e2e_test";
const ORG = "org_builder";
const OTHER_ORG = "org_someone_else";
const AGENT = "triage";
const HOUR = 60 * 60 * 1000;
const GRACE = 6 * HOUR;

/** drizzle-orm/d1's calls - prepare/bind/all/raw/run/first/batch - on SQLite. */
function d1Over(db: Database.Database): D1Database {
  const statement = (sql: string, params: unknown[] = []) => {
    const run = () => {
      const s = db.prepare(sql);
      return s.reader ? { rows: s.all(...params) as Record<string, unknown>[], changes: 0 } : { rows: [], changes: s.run(...params).changes };
    };
    return {
      bind: (...next: unknown[]) => statement(sql, next),
      all: async () => ({ results: run().rows, success: true, meta: {} }),
      raw: async () => {
        const s = db.prepare(sql);
        if (!s.reader) {
          s.run(...params);
          return [];
        }
        return s.raw(true).all(...params);
      },
      run: async () => {
        const r = run();
        return { results: r.rows, success: true, meta: { changes: r.changes } };
      },
      first: async () => run().rows[0] ?? null,
    };
  };
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (stmts: { all(): Promise<unknown> }[]) => {
      const out = [];
      for (const s of stmts) out.push(await s.all());
      return out;
    },
  } as unknown as D1Database;
}

type Push = { path: string; auth: string | null; body: Record<string, unknown> };
const pushes: Push[] = [];
let agentUp = true;
const notified: string[] = [];
let env: CloudflareEnv;
let sqlite: Database.Database;

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: async () => ({ env }),
}));
vi.mock("@/lib/notifications", () => ({
  builderRecipients: async () => ["builder"],
  notify: async (_env: unknown, _to: unknown, n: { kind: string }) => {
    notified.push(n.kind);
  },
}));

const { POST } = await import("./route");

let hook: { id: string; secret: string };
let customer: string;
let starter: AgentPlan; // $5 / month, 100 runs
let pro: AgentPlan; // $99 / month, 5000 runs
let pack: AgentPlan; // $10 once, 300 runs

beforeEach(async () => {
  pushes.length = 0;
  notified.length = 0;
  agentUp = true;
  sqlite = new Database(":memory:");
  sqlite.pragma("foreign_keys = OFF");
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(path.join(MIGRATIONS, file), "utf8").replaceAll("--> statement-breakpoint", ""));
  }
  const DB = d1Over(sqlite);
  env = {
    DB,
    WEBHOOK_KEY,
    AGENT_TOKEN_SECRET: "agent-token-secret-for-tests-only-0123456789",
    AGENT: {
      fetch: async (url: string, init: RequestInit) => {
        pushes.push({
          path: new URL(url).pathname,
          auth: new Headers(init.headers).get("authorization"),
          body: JSON.parse(String(init.body)),
        });
        return agentUp ? Response.json({ ok: true }) : new Response("down", { status: 500 });
      },
    },
  } as unknown as CloudflareEnv;

  const created = await createEndpoint(DB, { organizationId: ORG, provider: "stripe", baseUrl: "https://stranded.page" });
  await saveSigningSecret(DB, { organizationId: ORG, provider: "stripe", signingSecret: SIGNING_SECRET, encryptionKey: WEBHOOK_KEY });
  const [, , , id, secret] = new URL(created.fullUrl).pathname.split("/");
  hook = { id: id!, secret: secret! };

  customer = (await upsertEndUser(DB, { organizationId: ORG, userId: "user_customer" })).id;
  const plans = await replacePlans(DB, {
    organizationId: ORG,
    agentName: AGENT,
    plans: [
      { name: "Starter", priceAmount: 500, currency: "usd", grantRuns: 100, period: "month", checkoutUrl: "https://buy.stripe.com/test_starter" },
      { name: "Pro", priceAmount: 9900, currency: "usd", grantRuns: 5000, period: "month", checkoutUrl: "https://buy.stripe.com/test_pro" },
      { name: "Pack", priceAmount: 1000, currency: "usd", grantRuns: 300, period: "once", checkoutUrl: "https://buy.stripe.com/test_pack" },
    ],
  });
  [starter, pro, pack] = [plans.find((p) => p.name === "Starter")!, plans.find((p) => p.name === "Pro")!, plans.find((p) => p.name === "Pack")!];
});

/** The reference the CUSTOMER'S OWN BUY BUTTON puts on the link. */
function referenceFor(plan: AgentPlan, endUserId = customer): string {
  return new URL(checkoutHref(plan, endUserId)!).searchParams.get("client_reference_id")!;
}

async function signature(body: string, secret = SIGNING_SECRET, t = Math.floor(Date.now() / 1000)) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`));
  return `t=${t},v1=${Buffer.from(mac).toString("hex")}`;
}

let seq = 0;
async function deliver(type: string, object: Record<string, unknown>, opts: { id?: string; secret?: string } = {}) {
  const body = JSON.stringify({
    id: opts.id ?? `evt_${++seq}`,
    object: "event",
    type,
    created: Math.floor(Date.now() / 1000),
    data: { object },
  });
  const res = await POST(
    new Request(`https://stranded.page/api/hooks/${hook.id}/${hook.secret}`, {
      method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": await signature(body, opts.secret) },
      body,
    }),
    { params: Promise.resolve({ endpoint: hook.id, secret: hook.secret }) },
  );
  return { status: res.status, json: (await res.json()) as { status?: string; detail?: string; error?: string } };
}

function checkout(plan: AgentPlan, o: Record<string, unknown> = {}) {
  return {
    id: `cs_test_${++seq}`,
    object: "checkout.session",
    mode: plan.period === "once" ? "payment" : "subscription",
    client_reference_id: referenceFor(plan),
    customer: plan.period === "once" ? null : "cus_A",
    subscription: plan.period === "once" ? null : "sub_A",
    payment_status: "paid",
    status: "complete",
    amount_total: plan.priceAmount,
    currency: "usd",
    customer_details: { email: "payer@example.com" },
    ...o,
  };
}

const DAY = 24 * 60 * 60;
const P1 = Math.floor(Date.now() / 1000) - 2 * 60; // this renewal's period starts now
const P0 = P1 - 30 * DAY;
const P2 = P1 + 30 * DAY;

function renewalInvoice(o: Record<string, unknown> = {}, sub = "sub_A", cus = "cus_A") {
  return {
    id: `in_${++seq}`,
    object: "invoice",
    billing_reason: "subscription_cycle",
    customer: cus,
    amount_paid: 500,
    currency: "usd",
    status: "paid",
    // The month that just ENDED - what the invoice-level fields describe.
    period_start: P0,
    period_end: P1,
    parent: { type: "subscription_details", subscription_details: { subscription: sub } },
    lines: { object: "list", has_more: false, data: [{ id: "il_1", object: "line_item", amount: 500, period: { start: P1, end: P2 } }] },
    ...o,
  };
}

describe("a customer paying a builder through Stripe", () => {
  it("subscribes, gets runs, renews for the NEW month, and is never granted twice", async () => {
    const first = await deliver("checkout.session.completed", checkout(starter));
    expect(first).toEqual({ status: 200, json: { status: "applied" } });
    expect(pushes).toHaveLength(1);
    const grant = pushes[0]!;
    expect(grant.path).toBe(`/api/team/agent/${AGENT}/allowance`);
    expect(grant.auth).toMatch(/^Bearer .+/);
    expect(grant.body).toMatchObject({ grantKey: "stripe:sub:sub_A:initial", endUserId: customer, planName: "Starter", runs: 100 });
    // A month from the payment, plus the delivery grace.
    expect(grant.body.expiresAt as number).toBeGreaterThan(Date.now() + 27 * DAY * 1000);

    // The same month's invoice, which every new subscription also sends.
    const create = await deliver("invoice.paid", renewalInvoice({ billing_reason: "subscription_create" }));
    expect(create.json.status).toBe("ignored");
    expect(pushes).toHaveLength(1);

    const renewal = renewalInvoice();
    const renewed = await deliver("invoice.paid", renewal);
    expect(renewed.json.status).toBe("applied");
    expect(pushes[1]!.body).toMatchObject({ grantKey: `stripe:sub:sub_A:${P1 * 1000}`, runs: 100 });
    // THE LINE'S period, not the invoice's: the new month, not six hours.
    expect(pushes[1]!.body.expiresAt).toBe(P2 * 1000 + GRACE);

    // Stripe also sends invoice.payment_succeeded for that invoice: same
    // month, so a duplicate - pushed again, which the agent ignores by key.
    const sibling = await deliver("invoice.payment_succeeded", renewal);
    expect(sibling.json.status).toBe("duplicate");
    expect(pushes[2]!.body.grantKey).toBe(pushes[1]!.body.grantKey);

    const balance = await readBalance(env.DB, { endUserId: customer, agentName: AGENT });
    expect(balance.granted).toBe(200);
  });

  it("retries a grant that could not reach the agent until it lands", async () => {
    agentUp = false;
    const event = checkout(starter);
    const failed = await deliver("checkout.session.completed", event, { id: "evt_retry" });
    expect(failed.status).toBe(503);
    expect(notified).toContain("meter_push_failed");

    agentUp = true;
    const retried = await deliver("checkout.session.completed", event, { id: "evt_retry" });
    expect(retried).toEqual({ status: 200, json: { status: "duplicate" } });
    expect(pushes.at(-1)!.body).toMatchObject({ grantKey: "stripe:sub:sub_A:initial", runs: 100 });
    // Recorded once, however many times it was delivered.
    expect((await readBalance(env.DB, { endUserId: customer, agentName: AGENT })).granted).toBe(100);
  });

  it("grants a one-off pack that never expires, with no Stripe customer", async () => {
    const res = await deliver("checkout.session.completed", checkout(pack), { id: "evt_pack" });
    expect(res.json.status).toBe("applied");
    expect(pushes[0]!.body).toMatchObject({ grantKey: "stripe:evt:evt_pack", runs: 300, expiresAt: null });
  });

  it("waits for a bank debit to clear", async () => {
    const session = checkout(starter, { payment_status: "unpaid" });
    const pending = await deliver("checkout.session.completed", session);
    expect(pending.json.status).toBe("ignored");
    expect(pushes).toHaveLength(0);

    const cleared = await deliver("checkout.session.async_payment_succeeded", { ...session, payment_status: "paid" });
    expect(cleared.json.status).toBe("applied");
    expect(pushes[0]!.body).toMatchObject({ grantKey: "stripe:sub:sub_A:initial", runs: 100 });
  });

  it("binds a free trial without granting, then grants on the first real payment", async () => {
    const trial = await deliver("checkout.session.completed", checkout(starter, { payment_status: "no_payment_required", amount_total: 0, subscription: "sub_T", customer: "cus_T" }));
    expect(trial.json.status).toBe("applied");
    expect(pushes).toHaveLength(0);
    expect(notified).not.toContain("unmatched_payment");

    const paid = await deliver("invoice.paid", renewalInvoice({}, "sub_T", "cus_T"));
    expect(paid.json.status).toBe("applied");
    expect(pushes[0]!.body).toMatchObject({ endUserId: customer, runs: 100, expiresAt: P2 * 1000 + GRACE });

    // And the month after that finds the now-real binding.
    const next = await deliver("invoice.paid", renewalInvoice({ lines: { data: [{ period: { start: P2, end: P2 + 30 * DAY } }] } }, "sub_T", "cus_T"));
    expect(next.json.status).toBe("applied");
  });

  it("does not let a trial on a cheap link claim an expensive tier", async () => {
    await deliver("checkout.session.completed", checkout(starter, { client_reference_id: referenceFor(pro), payment_status: "no_payment_required", amount_total: 0, subscription: "sub_X", customer: "cus_X" }));
    const paid = await deliver("invoice.paid", renewalInvoice({ amount_paid: 500 }, "sub_X", "cus_X"));
    expect(paid.json).toEqual({ status: "unmatched", detail: "paid less than the tier its trial named" });
    expect(pushes).toHaveLength(0);
    expect(notified).toContain("unmatched_payment");
  });

  it("parks a $5 payment whose reference was edited to name the $99 tier", async () => {
    const res = await deliver("checkout.session.completed", checkout(starter, { client_reference_id: referenceFor(pro) }));
    expect(res.json).toEqual({ status: "unmatched", detail: "paid less than the tier it names" });
    expect(pushes).toHaveLength(0);
  });

  it("parks a reference naming another builder's customer", async () => {
    const stranger = (await upsertEndUser(env.DB, { organizationId: OTHER_ORG, userId: "user_elsewhere" })).id;
    const res = await deliver("checkout.session.completed", checkout(starter, { client_reference_id: referenceFor(starter, stranger) }));
    expect(res.json).toEqual({ status: "unmatched", detail: "reference did not resolve" });
    expect(pushes).toHaveLength(0);
  });

  it("takes the runs back on a refund, and keeps them on a cancellation", async () => {
    await deliver("checkout.session.completed", checkout(starter));
    const cancelled = await deliver("customer.subscription.deleted", { id: "sub_A", object: "subscription", customer: "cus_A", status: "canceled" });
    expect(cancelled.json.status).toBe("applied");
    expect(pushes).toHaveLength(1);

    const refunded = await deliver("charge.refunded", { id: "ch_1", object: "charge", customer: "cus_A", amount_refunded: 500, currency: "usd" });
    expect(refunded.json.status).toBe("applied");
    expect(pushes[1]!.body).toEqual({ revoke: true, endUserId: customer, before: expect.any(Number) });
  });

  // A one-off Payment Link makes no Stripe Customer by default, so the pack's
  // checkout and its refund share nothing but the PaymentIntent (27 Sep 2026).
  it("finds a pack bought with no customer when it is refunded", async () => {
    await deliver("checkout.session.completed", checkout(pack, { payment_intent: "pi_P" }));
    const refunded = await deliver("charge.refunded", { id: "ch_P", object: "charge", customer: null, payment_intent: "pi_P", amount_refunded: 1000, currency: "usd" });
    expect(refunded.json.status).toBe("applied");
    expect(pushes.at(-1)!.body).toMatchObject({ revoke: true, endUserId: customer });
  });

  // A failed revoke answered 200 until 27 Sep 2026, so Stripe never retried it
  // and the refunded customer kept spending.
  it("answers 503 when the revoke cannot reach the agent, and revokes on the redelivery", async () => {
    await deliver("checkout.session.completed", checkout(starter));
    agentUp = false;
    const first = await deliver("charge.refunded", { id: "ch_R", object: "charge", customer: "cus_A", amount_refunded: 500, currency: "usd" }, { id: "evt_refund" });
    expect(first.status).toBe(503);
    agentUp = true;
    pushes.length = 0;
    const again = await deliver("charge.refunded", { id: "ch_R", object: "charge", customer: "cus_A", amount_refunded: 500, currency: "usd" }, { id: "evt_refund" });
    expect(again.status).toBe(200);
    expect(again.json.status).toBe("duplicate");
    expect(pushes).toHaveLength(1);
    expect(pushes[0]!.body).toMatchObject({ revoke: true, endUserId: customer });
  });

  it("refuses an event not signed with the builder's secret, and records nothing", async () => {
    const res = await deliver("checkout.session.completed", checkout(starter), { secret: "whsec_forged" });
    expect(res.status).toBe(400);
    expect(pushes).toHaveLength(0);
    expect(sqlite.prepare("SELECT count(*) n FROM end_user_entitlement_event").get()).toEqual({ n: 0 });
  });
});
