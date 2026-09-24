"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { CreditCard, ExternalLink, KeyRound, Plug, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { LISTING_CATEGORIES, listedCategory } from "@/lib/listing-categories";
import { SuccessTick } from "@/components/ui/success-tick";
import { CopyValue } from "@/components/app/connect-guides";
import { LlmKeyForm } from "@/components/app/llm-key-form";
import { PricingEditor } from "@/components/app/pricing-editor";
import { customerAgentHref, agentListingHref } from "@/lib/customer-nav";
import { openBlankPopup, runOAuthPopup } from "@/lib/connect-popup";
import type { SetupJourney, SetupStep } from "@/lib/agent-config";
import { cn } from "@/lib/utils";

// THE CARDS THE SETUP CHAT DRAWS (23 Sep 2026). Each one is the answer to a
// tool call the agent made (apps/agent/src/setup-journey.ts) and each one
// writes through the same human-only route the dashboard uses. When a card
// finishes it posts a short receipt into the chat, which is how the model
// learns what happened without ever seeing a secret.

export type SecureField = {
  key: string;
  label: string;
  secret?: boolean;
  placeholder?: string;
  optional?: boolean;
};

/** A request to turn the chat input into a secure field. `submit` gets the
 *  values and returns an error to show, or null on success. The values go to
 *  our API from here and never into a chat message. */
export type SecureRequest = {
  title: string;
  fields: SecureField[];
  submit: (values: Record<string, string>) => Promise<string | null>;
};

export type SetupCtx = {
  agentName: string;
  orgSlug: string;
  journey: SetupJourney | null;
  requestSecure: (r: SecureRequest) => void;
  receipt: (text: string) => void;
  markStep: (step: SetupStep, status: "done" | "skipped") => Promise<void>;
  celebrate: (big?: boolean) => void;
  onPublished: () => Promise<void>;
};

export const SetupContext = createContext<SetupCtx | null>(null);
function useSetup(): SetupCtx {
  const ctx = useContext(SetupContext);
  if (!ctx) throw new Error("setup card outside SetupContext");
  return ctx;
}

async function patchConfig(agentName: string, body: Record<string, unknown>): Promise<string | null> {
  const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/config`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return data.error ?? "That did not save.";
}

/** The frame every card shares: an icon, a title, and the body. Tinted, no
 *  border - the chat is borderless and a boxed card would be the only box. */
export function SetupCardFrame({
  icon,
  title,
  done,
  children,
}: {
  icon: ReactNode;
  title: string;
  done?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "mt-3 max-w-xl rounded-lg bg-card p-4 shadow-raise transition-colors sm:p-5",
        done && "bg-ok-soft/40",
      )}
    >
      <div className="mb-3 flex items-center gap-2.5">
        {done ? (
          <SuccessTick size={26} />
        ) : (
          <span className="flex h-[26px] w-[26px] items-center justify-center rounded-md bg-accent/15 text-accent">
            {icon}
          </span>
        )}
        <p className="text-[15px] font-semibold text-foreground">{title}</p>
      </div>
      {children}
    </div>
  );
}

function ErrorLine({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="alert" className="mt-3 rounded-md bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
      {text}
    </p>
  );
}

// ------------------------------------------------------------------ brain

/** The one card with no model behind it: the agent cannot think until it has
 *  a key, so this step is scripted. It is the same key form as Keys, so the
 *  builder picks the provider, the model and the effort themselves. */
export function BrainCard({ onSaved }: { onSaved: (model: string) => void }) {
  const [done, setDone] = useState<string | null>(null);

  if (done) {
    return (
      <SetupCardFrame icon={<Sparkles className="h-4 w-4" />} title="Brain connected" done>
        <p className="text-[14px] leading-relaxed text-muted-foreground">
          Thinking with <span className="font-mono text-[13px] text-foreground">{done}</span>.
        </p>
      </SetupCardFrame>
    );
  }

  return (
    <SetupCardFrame icon={<Sparkles className="h-4 w-4" />} title="Give me a brain">
      <LlmKeyForm
        submitLabel="Connect"
        onSaved={(_id, model) => {
          setDone(model ?? "your model");
          onSaved(model ?? "");
        }}
      />
    </SetupCardFrame>
  );
}

// ------------------------------------------------------------- connection

type BucketA = { id: string; label: string; fields: string[]; connected: boolean };
type BucketB = {
  id: string;
  label: string;
  connected: boolean;
  broken?: boolean;
  needsOAuthApp?: boolean;
  hasOAuthApp?: boolean;
  isCustom?: boolean;
};
type Connections = { bucketA?: BucketA[]; bucketB?: BucketB[]; callbackUrl?: string; error?: string };

async function readConnections(agentName: string): Promise<Connections> {
  const res = await fetch(`/api/team/connections?agent=${encodeURIComponent(agentName)}`, { cache: "no-store" });
  return (await res.json().catch(() => ({}))) as Connections;
}

function fieldsFor(entry: BucketA): SecureField[] {
  return entry.fields.map((f) => ({
    key: f,
    label: f,
    secret: /pass|token|secret|key/i.test(f),
    placeholder: entry.id === "imap" && f === "port" ? "993" : undefined,
  }));
}

export function ConnectionCard({
  vendorId,
  label,
  reason,
}: {
  vendorId: string | null;
  label: string;
  reason: string;
}) {
  const { agentName, requestSecure, receipt, celebrate } = useSetup();
  const [conns, setConns] = useState<Connections | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [savedApp, setSavedApp] = useState(false);
  // OAuth app first and preselected (owner, 24 Sep 2026): it is the only way
  // each customer brings their own account. A token is one key for everyone.
  const [how, setHow] = useState<"token" | "oauth">("oauth");

  useEffect(() => {
    void readConnections(agentName).then(setConns);
  }, [agentName]);

  // The IMAP inbox, or any vendor by its MCP server URL. One-click catalog
  // vendors are hidden (owner, 23 Sep 2026); one already connected still
  // shows as done.
  const imap = vendorId === "imap" ? conns?.bucketA?.find((a) => a.id === "imap") : undefined;
  const vendor = conns?.bucketB?.find(
    (b) => b.id === vendorId || b.label.toLowerCase() === label.toLowerCase(),
  );
  // An OAuth app is saved, not signed in to: each customer connects their own
  // account, and so does the builder when they test as one.
  const isDone =
    connected || Boolean(imap?.connected) || Boolean(vendor?.connected && !vendor.broken) || Boolean(vendor?.hasOAuthApp);

  async function succeed(saved = false) {
    setConnected(true);
    setSavedApp(saved);
    celebrate();
    // Not markStep: a job can need several tools, and one card finishing the
    // step moved setup on after the first (24 Sep 2026). The agent marks
    // "tools" done once the builder says nothing else is needed.
    receipt(
      saved
        ? `✓ ${label} OAuth app saved. Each customer signs in with their own ${label} account - the builder too, when testing as a customer.`
        : `✓ ${label} connected.`,
    );
  }

  /** POST the server, and follow an OAuth URL in a popup if one comes back. */
  async function addServer(body: Record<string, unknown>, popup: Window | null): Promise<string | null> {
    const res = await fetch("/api/team/mcp/custom", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, name: label, agentName }),
    });
    const data = (await res.json().catch(() => ({}))) as { authUrl?: string; error?: string; id?: string; state?: string };
    if (!res.ok || data.error) {
      popup?.close();
      return data.error ?? "That did not connect.";
    }
    if (data.state === "saved") {
      await succeed(true);
      return null;
    }
    if (data.authUrl) {
      const id = data.id;
      const ok = await runOAuthPopup(popup, data.authUrl, async () => {
        const fresh = await readConnections(agentName);
        setConns(fresh);
        return Boolean(fresh.bucketB?.find((b) => b.id === id)?.connected);
      });
      if (!ok) return "The sign-in window closed before it finished. Try again.";
    } else {
      popup?.close();
    }
    await succeed();
    return null;
  }

  function ask(kind: "token" | "oauth" | "none") {
    setError(null);
    const url: SecureField = { key: "url", label: "Server URL", placeholder: "https://…/mcp" };
    const fields: SecureField[] =
      kind === "token"
        ? [url, { key: "token", label: "Token", secret: true, placeholder: "Paste the token" }]
        : kind === "oauth"
          ? [
              url,
              { key: "clientId", label: "Client ID", placeholder: "Paste the client ID" },
              { key: "clientSecret", label: "Client secret", secret: true, placeholder: "Paste the client secret" },
            ]
          : [url];
    requestSecure({
      title: `${label}`,
      fields,
      submit: (v) =>
        addServer(
          kind === "token"
            ? { url: v.url, token: v.token }
            : kind === "oauth"
              ? { url: v.url, clientId: v.clientId, clientSecret: v.clientSecret, saveOnly: true }
              : { url: v.url },
          kind === "none" ? openBlankPopup() : null,
        ),
    });
  }

  function askImap(entry: BucketA) {
    requestSecure({
      title: "Inbox (IMAP)",
      fields: fieldsFor(entry),
      submit: async (values) => {
        const res = await fetch("/api/team/credential", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ provider: "imap", ...values }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) return data.error ?? "Could not sign in to that mailbox.";
        await succeed();
        return null;
      },
    });
  }

  if (!conns) {
    return (
      <SetupCardFrame icon={<Plug className="h-4 w-4" />} title={`Connect ${label}`}>
        <p className="text-[14px] text-muted-foreground">One moment…</p>
      </SetupCardFrame>
    );
  }

  if (isDone) {
    return (
      <SetupCardFrame icon={<Plug className="h-4 w-4" />} title={savedApp || (vendor?.hasOAuthApp && !vendor.connected) ? `${label} set up` : `${label} connected`} done>
        <p className="text-[14px] leading-relaxed text-muted-foreground">{reason}</p>
      </SetupCardFrame>
    );
  }

  const choice = (value: "token" | "oauth", title: string, what: string) => (
    <button
      type="button"
      onClick={() => setHow(value)}
      aria-pressed={how === value}
      className={cn(
        "rounded-md border px-3 py-2 text-left transition-colors",
        how === value ? "border-foreground bg-elevated" : "border-border hover:bg-muted",
      )}
    >
      <span className="block text-[13px] font-medium text-foreground">{title}</span>
      <span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground">{what}</span>
    </button>
  );

  return (
    <SetupCardFrame icon={<Plug className="h-4 w-4" />} title={`Connect ${label}`}>
      <p className="mb-3 text-[14px] leading-relaxed text-foreground/80">{reason}</p>
      {imap ? (
        <>
          <p className="text-[14px] leading-relaxed text-muted-foreground">
            Needs an app password, not your normal one. Gmail: host <code className="font-mono text-[12px]">imap.gmail.com</code>,
            port <code className="font-mono text-[12px]">993</code>. Outlook does not allow this.
          </p>
          <Button className="mt-4" onClick={() => askImap(imap)}>
            <KeyRound className="h-4 w-4" /> Enter mailbox details
          </Button>
        </>
      ) : (
        <>
          <p className="mb-2 text-[13px] text-muted-foreground">How does it sign in?</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {choice("oauth", "OAuth app (recommended)", `Each customer signs in with their own ${label} account.`)}
            {choice("token", "A token", `One key of yours, shared by every customer - they all act as you.`)}
          </div>
          {(
            <div className="mt-4 space-y-2 text-[14px] leading-relaxed text-muted-foreground">
              <p>You need {label}&apos;s MCP server URL - its docs list it, usually ending in <code className="font-mono text-[12px]">/mcp</code>.</p>
              {how === "token" ? (
                <p>Then create a token in {label}&apos;s settings with only the access this job needs.</p>
              ) : (
                <div>
                  Then create an OAuth app in {label}&apos;s developer settings with this callback URL:
                  <CopyValue value={conns.callbackUrl ?? ""} />
                </div>
              )}
              <Button className="mt-2" onClick={() => ask(how)}>
                <KeyRound className="h-4 w-4" /> {how === "token" ? "Enter URL and token" : "Enter URL, client ID and secret"}
              </Button>
            </div>
          )}
          <button
            type="button"
            onClick={() => ask("none")}
            className="mt-3 block text-[12px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            It needs neither
          </button>
        </>
      )}
      <ErrorLine text={error} />
    </SetupCardFrame>
  );
}

// -------------------------------------------------------------- customers

const FEATURES: Record<string, { key: string; title: string; what: string }> = {
  schedules: {
    key: "endUserSchedules",
    title: "Their own schedules",
    what: "Customers can set this agent to run for them on a timer.",
  },
  webhooks: {
    key: "endUserWebhooks",
    title: "Their own webhook",
    what: "Customers get a private URL that starts a run when their other tools call it.",
  },
  editor: {
    key: "endUserMcp",
    title: "Use it from their editor",
    what: "Customers can call this agent from Claude Code, Cursor and others. Those runs spend your model key without you watching.",
  },
  uploads: {
    key: "endUserUploads",
    title: "Attach images and documents",
    what: "Customers can attach files in the chat. Images need a model that can see.",
  },
  approval: {
    key: "endUserApproval",
    title: "Approve each action",
    what: "Before this agent changes anything in a customer's accounts, the customer presses Allow.",
  },
};

export function CustomerFeatureCard({ feature, reason }: { feature: string; reason: string }) {
  const { agentName, receipt, celebrate } = useSetup();
  const f = FEATURES[feature];
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!f) return null;

  async function choose(on: boolean) {
    setError(null);
    const err = await patchConfig(agentName, { [f.key]: on });
    if (err) {
      setError(err);
      return;
    }
    setAnswer(on);
    celebrate();
    // One feature is not the step; the agent marks "customers" done (see tools).
    receipt(on ? `✓ Customers get: ${f.title.toLowerCase()}.` : `✓ Not for customers: ${f.title.toLowerCase()}.`);
  }

  return (
    <SetupCardFrame icon={<Sparkles className="h-4 w-4" />} title={f.title} done={answer !== null}>
      <p className="text-[14px] leading-relaxed text-muted-foreground">{f.what}</p>
      <p className="mt-2 text-[14px] leading-relaxed text-foreground/80">{reason}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" variant={answer === true ? "default" : "outline"} onClick={() => choose(true)}>
          Yes, customers get this
        </Button>
        <Button size="sm" variant={answer === false ? "default" : "outline"} onClick={() => choose(false)}>
          No, keep it off
        </Button>
      </div>
      <ErrorLine text={error} />
    </SetupCardFrame>
  );
}

// ---------------------------------------------------------------- payment

/** Stranded's own bill (owner, 23 Sep 2026): before the listing, the builder
 *  saves a card with Dodo Payments. It is the auto top-up mandate the Billing
 *  page arms, with its defaults; the card itself only ever reaches Dodo. */
export function PaymentCard() {
  const { receipt, markStep, celebrate } = useSetup();
  const [state, setState] = useState<{ armed: boolean; available: boolean; price: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function read() {
    const res = await fetch("/api/team/billing", { cache: "no-store" });
    const b = (await res.json().catch(() => ({}))) as {
      autoTopup?: { subscriptionId: string | null } | null;
      topupAvailable?: boolean;
      price?: string;
      error?: string;
    };
    const next = { armed: Boolean(b.autoTopup?.subscriptionId), available: Boolean(b.topupAvailable), price: b.price ?? "" };
    setState(next);
    return next;
  }

  useEffect(() => {
    void read();
  }, []);

  async function done() {
    setState((s) => (s ? { ...s, armed: true } : s));
    celebrate();
    await markStep("payment", "done");
    receipt("✓ Payment method added.");
  }

  async function add() {
    setBusy(true);
    setError(null);
    const popup = openBlankPopup();
    const res = await fetch("/api/team/billing/auto-topup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ thresholdCents: 500, amountCents: 2000 }),
    });
    const body = (await res.json().catch(() => ({}))) as { checkoutUrl?: string | null; error?: string };
    if (!res.ok || body.error) {
      popup?.close();
      setBusy(false);
      setError(body.error ?? "Could not open Dodo Payments. Try again.");
      return;
    }
    const ok = body.checkoutUrl
      ? await runOAuthPopup(popup, body.checkoutUrl, async () => (await read()).armed)
      : (popup?.close(), true);
    setBusy(false);
    if (!ok) {
      setError("The payment window closed before it finished. Try again.");
      return;
    }
    await done();
  }

  if (!state) {
    return (
      <SetupCardFrame icon={<CreditCard className="h-4 w-4" />} title="Payment method">
        <p className="text-[14px] text-muted-foreground">One moment…</p>
      </SetupCardFrame>
    );
  }

  return (
    <SetupCardFrame icon={<CreditCard className="h-4 w-4" />} title={state.armed ? "Payment method added" : "Payment method"} done={state.armed}>
      <p className="text-[14px] leading-relaxed text-muted-foreground">
        {state.armed
          ? "Your balance tops up by $20 whenever it drops below $5. Change it any time under Billing."
          : `${state.price ? `${state.price}. ` : ""}Add a card once and we top up your balance by $20 when it drops below $5.`}
      </p>
      {!state.armed &&
        (state.available ? (
          <Button className="mt-4" disabled={busy} onClick={add}>
            <CreditCard className="h-4 w-4" /> {busy ? "Waiting for Dodo Payments…" : "Add payment method"}
          </Button>
        ) : (
          <p className="mt-3 text-[13px] text-muted-foreground">Payments are not switched on here yet, so you can skip this.</p>
        ))}
      <ErrorLine text={error} />
    </SetupCardFrame>
  );
}

// ---------------------------------------------------------------- listing

export function ListingCard() {
  const { agentName, journey, receipt, markStep, celebrate } = useSetup();
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [pricingNote, setPricingNote] = useState("");
  const [drafting, setDrafting] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(journey?.progress.listing === "done");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // What is already saved first, then a fresh draft for any empty box.
      const cfg = (await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/config`)
        .then((r) => r.json())
        .catch(() => ({}))) as { category?: string | null; description?: string | null; pricingNote?: string | null };
      if (cancelled) return;
      setCategory((v) => v || listedCategory(cfg.category));
      setDescription((v) => v || cfg.description || "");
      setPricingNote((v) => v || cfg.pricingNote || "");
      if (!cfg.description) {
        const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/listing-draft`, { method: "POST" });
        const body = (await res.json().catch(() => ({}))) as {
          draft?: { category: string; description: string; pricingNote: string };
        };
        if (!cancelled && body.draft) {
          setCategory((v) => v || listedCategory(body.draft!.category));
          setDescription((v) => v || body.draft!.description);
          setPricingNote((v) => v || body.draft!.pricingNote);
        }
      }
      if (!cancelled) setDrafting(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [agentName]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const err = await patchConfig(agentName, {
      category: category.trim(),
      description: description.trim(),
      pricingNote: pricingNote.trim(),
    });
    setSaving(false);
    if (err) {
      setError(err);
      return;
    }
    setSaved(true);
    celebrate();
    await markStep("listing", "done");
    receipt("✓ Listing saved.");
  }

  return (
    <SetupCardFrame icon={<Sparkles className="h-4 w-4" />} title="Your public listing" done={saved}>
      <p className="mb-4 text-[14px] leading-relaxed text-muted-foreground">
        {drafting
          ? "Writing a first draft from what we agreed…"
          : "My draft - change anything. Nothing is public until you press Publish at the end."}
      </p>
      <form onSubmit={save} className="space-y-3">
        <Field label="Category">
          <Select value={category} onChange={(e) => { setCategory(e.target.value); setSaved(false); }}>
              <option value="">Choose a category</option>
              {LISTING_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
        </Field>
        <Field label="What it does">
          <Textarea
            value={description}
            maxLength={280}
            rows={3}
            onChange={(e) => { setDescription(e.target.value); setSaved(false); }}
            placeholder="One or two sentences a customer reads before trying it."
          />
        </Field>
        <Field label="Pricing in a few words">
          <Input value={pricingNote} maxLength={80} onChange={(e) => { setPricingNote(e.target.value); setSaved(false); }} placeholder="Free while in beta" />
        </Field>
        <Button type="submit" size="sm" disabled={saving || !description.trim()}>
          {saving ? "Saving…" : saved ? "Saved" : "Save listing"}
        </Button>
      </form>
      <ErrorLine text={error} />
    </SetupCardFrame>
  );
}

// ------------------------------------------------------------------- test

export function TestCard() {
  const { agentName, orgSlug, journey, receipt, markStep, celebrate } = useSetup();
  const [done, setDone] = useState(journey?.progress.test === "done");
  return (
    <SetupCardFrame icon={<ExternalLink className="h-4 w-4" />} title="Try it as a customer" done={done}>
      <p className="text-[14px] leading-relaxed text-muted-foreground">
        This opens your agent exactly the way a customer meets it, in a new tab. You are signed in as
        yourself, so connect your own accounts there if it asks.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <a
          href={customerAgentHref(orgSlug, agentName, "chat")}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-[12px] text-background hover:opacity-85"
        >
          Open as a customer <ExternalLink className="h-3.5 w-3.5" />
        </a>
        <Button
          size="sm"
          variant="outline"
          disabled={done}
          onClick={async () => {
            setDone(true);
            celebrate();
            await markStep("test", "done");
            receipt("✓ Tested it as a customer - it works.");
          }}
        >
          It works
        </Button>
      </div>
    </SetupCardFrame>
  );
}

// ---------------------------------------------------------------- pricing

export function PricingCard() {
  const { agentName, journey, receipt, markStep, celebrate } = useSetup();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(journey?.progress.pricing === "done");

  async function finish(text: string) {
    setDone(true);
    setOpen(false);
    celebrate();
    await markStep("pricing", "done");
    receipt(text);
  }

  return (
    <SetupCardFrame icon={<Sparkles className="h-4 w-4" />} title="Pricing" done={done}>
      <p className="text-[14px] leading-relaxed text-muted-foreground">
        Free is a fine start. To charge, add a tier - your own payment processor takes the money, and we
        count the runs.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => finish("✓ Free for now.")}>
          Keep it free
        </Button>
        <Button size="sm" variant={open ? "subtle" : "default"} onClick={() => setOpen((v) => !v)}>
          {open ? "Hide pricing" : "Set prices"}
        </Button>
      </div>
      {open && (
        <div className="mt-5 border-t border-border pt-5">
          <PricingEditor name={agentName} canManage />
          <Button className="mt-4" size="sm" onClick={() => finish("✓ Pricing saved.")}>
            Done with pricing
          </Button>
        </div>
      )}
    </SetupCardFrame>
  );
}

// ---------------------------------------------------------------- publish

const CHECKLIST: { step: SetupStep; label: string }[] = [
  { step: "job", label: "Job" },
  { step: "tools", label: "Tools" },
  { step: "customers", label: "Customer features" },
  { step: "payment", label: "Payment method" },
  { step: "listing", label: "Listing" },
  { step: "test", label: "Tested" },
  { step: "pricing", label: "Pricing" },
];

export function PublishCard() {
  const { agentName, orgSlug, journey, onPublished } = useSetup();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(journey?.progress.live === "done");

  async function publish() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/listing`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok || body.error) {
      setBusy(false);
      setError(body.error ?? "Could not publish. Save the listing first, then try again.");
      return;
    }
    await onPublished();
    setBusy(false);
    setLive(true);
  }

  return (
    <SetupCardFrame icon={<Sparkles className="h-4 w-4" />} title={live ? "You are live" : "Ready to go live?"} done={live}>
      <ul className="mb-4 grid grid-cols-2 gap-x-4 gap-y-1.5">
        {CHECKLIST.map(({ step, label }) => {
          const s = journey?.progress[step];
          return (
            <li key={step} className="flex items-center gap-2 text-[14px]">
              <span
                className={cn(
                  "flex h-4 w-4 items-center justify-center rounded-full text-[10px]",
                  s === "done" ? "bg-ok text-background" : "bg-muted text-muted-foreground",
                )}
              >
                {s === "done" ? "✓" : s === "skipped" ? "–" : ""}
              </span>
              <span className={cn(s ? "text-foreground" : "text-muted-foreground")}>{label}</span>
            </li>
          );
        })}
      </ul>
      {live ? (
        <div className="flex flex-wrap gap-2">
          <a
            href={agentListingHref(orgSlug, agentName)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-[12px] text-background hover:opacity-85"
          >
            See your listing <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <a href="/overview" className="inline-flex items-center rounded-md bg-muted px-3 py-1.5 text-[12px] hover:bg-elevated">
            Go to your dashboard
          </a>
        </div>
      ) : (
        <>
          <p className="mb-4 text-[14px] leading-relaxed text-muted-foreground">
            Publishing lists your agent in the directory at{" "}
            <span className="font-mono text-[13px] text-foreground">
              stranded.page{agentListingHref(orgSlug, agentName)}
            </span>
            . You can unlist it any time from its Listing tab.
          </p>
          <Button disabled={busy} onClick={publish}>
            {busy ? "Publishing…" : "Publish"}
          </Button>
        </>
      )}
      <ErrorLine text={error} />
    </SetupCardFrame>
  );
}
