"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { CreditCard, KeyRound, Plug, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SuccessTick } from "@/components/ui/success-tick";
import { CopyValue } from "@/components/app/connect-guides";
import { LlmKeyForm } from "@/components/app/llm-key-form";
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
export function BrainCard({
  onSaved,
  forAgent,
}: {
  onSaved: (model: string) => void;
  /** Changing the brain of one agent (the setup chat's way back). Without it
   *  the key lands in the org's default slot, which is right for a team's
   *  first key but re-brained every agent on that slot when used to fix one
   *  (26 Sep 2026: a new agent on a named key with a dead key kept failing,
   *  and its siblings on the default slot silently changed model). So a
   *  change saves a config named after this agent and points it there. */
  forAgent?: { name: string; title: string };
}) {
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
        {...(forAgent ? { endpoint: "/api/team/llm-configs", fixedName: forAgent.title } : {})}
        onSaved={async (id, model) => {
          if (forAgent && id) {
            const res = await fetch(`/api/team/agent/${encodeURIComponent(forAgent.name)}/config`, {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ llmCredentialId: id }),
            }).catch(() => null);
            if (!res?.ok) {
              setError("The key saved, but this agent could not be switched to it. Try again.");
              return;
            }
          }
          setDone(model ?? "your model");
          onSaved(model ?? "");
        }}
      />
      <ErrorLine text={error} />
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
  signIn = null,
}: {
  vendorId: string | null;
  label: string;
  reason: string;
  /** What the builder told the agent about signing in, if anything. */
  signIn?: "oauth" | "token" | "none" | null;
}) {
  const { agentName, requestSecure, receipt, celebrate } = useSetup();
  const [conns, setConns] = useState<Connections | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [savedApp, setSavedApp] = useState(false);
  // OAuth app first and preselected (owner, 24 Sep 2026): it is the only way
  // each customer brings their own account. A token is one key for everyone.
  // ...unless the builder already said: a server they called sign-in free
  // opened on "OAuth app (recommended)" anyway (26 Sep 2026).
  const [how, setHow] = useState<"token" | "oauth">(signIn === "token" ? "token" : "oauth");
  const [noSignIn, setNoSignIn] = useState(signIn === "none");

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
      ) : noSignIn ? (
        <>
          <p className="text-[14px] leading-relaxed text-muted-foreground">
            It needs no sign-in, so all it takes is {label}&apos;s MCP server URL - its docs list it,
            usually ending in <code className="font-mono text-[12px]">/mcp</code>.
          </p>
          <Button className="mt-4" onClick={() => ask("none")}>
            <KeyRound className="h-4 w-4" /> Enter the server URL
          </Button>
          <button
            type="button"
            onClick={() => setNoSignIn(false)}
            className="mt-3 block text-[12px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            It needs a sign-in after all
          </button>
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

/** Stranded's own bill, as a WALL between the setup chat and the dashboard
 *  (owner, 24 Sep 2026): no skip, because a builder who reaches the dashboard
 *  without one has no reason to come back for it. It is the auto top-up
 *  mandate the Billing page arms, with its defaults; the card itself only
 *  ever reaches Dodo. A team that already has one goes straight through, and
 *  so does a deployment where payments are not switched on. */
/** Dodo's `status` on the return URL for a payment that did not happen. */
const PAYMENT_FAILED = new Set(["failed", "cancelled", "expired"]);

export function PaymentWall({ agentName, onDone }: { agentName: string; onDone: () => void }) {
  const [state, setState] = useState<{ armed: boolean; available: boolean; price: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function read() {
    const res = await fetch("/api/team/billing", { cache: "no-store" }).catch(() => null);
    const b = (await res?.json().catch(() => ({}))) as {
      autoTopup?: { active: boolean } | null;
      topupAvailable?: boolean;
      price?: string;
    } | undefined;
    // `active`, which is what /api/team/billing sends. This read
    // `subscriptionId`, a field that route never had, so the wall could not
    // see a mandate and asked a team that had paid to pay again (25 Sep 2026).
    const next = { armed: b?.autoTopup?.active === true, available: Boolean(b?.topupAvailable), price: b?.price ?? "" };
    setState(next);
    return next;
  }

  // Payment happens in this tab, not a popup (owner, 25 Sep 2026): a popup
  // that failed landed on the Billing page and the wall waited forever. Dodo
  // sends the builder back here with `status` on the URL, and a failure shows
  // this same card again with one line saying so.
  useEffect(() => {
    const url = new URL(window.location.href);
    const status = url.searchParams.get("status");
    const subscriptionId = url.searchParams.get("subscription_id");
    const paid = status !== null && !PAYMENT_FAILED.has(status);
    if (status && !paid) {
      setError("The payment didn't go through. Try again.");
      for (const k of ["status", "subscription_id", "payment_id", "email"]) url.searchParams.delete(k);
      window.history.replaceState(null, "", url);
    }
    // A successful return keeps its query string until the wall is passed, so
    // a reload mid-confirm resumes confirming instead of asking to pay again.
    // Dodo is asked directly (the webhook trails), and the wall opens on the
    // PAYMENT succeeding - the mandate itself can sit at `pending` for a
    // while after that, and the webhook arms it when it activates.
    const confirm = async () => {
      if (!subscriptionId) return false;
      const res = await fetch("/api/team/billing/auto-topup", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subscriptionId }),
      }).catch(() => null);
      const b = (await res?.json().catch(() => null)) as { paid?: boolean } | null;
      return b?.paid === true;
    };
    void (async () => {
      if (paid) setConfirming(true);
      for (let i = 0; paid && subscriptionId && i < 20; i++) {
        if (await confirm()) return onDone();
        await new Promise((r) => setTimeout(r, 1500));
      }
      const s = await read();
      setConfirming(false);
      if (s.armed) onDone();
      else if (paid) setError("Dodo hasn't confirmed the payment yet. Refresh in a minute.");
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function add() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/team/billing/auto-topup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ thresholdCents: 500, amountCents: 2000, chargeNow: true, setupAgent: agentName }),
    });
    const body = (await res.json().catch(() => ({}))) as { checkoutUrl?: string | null; error?: string };
    if (!res.ok || body.error) {
      setBusy(false);
      setError(body.error ?? "Could not open Dodo Payments. Try again.");
      return;
    }
    if (body.checkoutUrl) window.location.href = body.checkoutUrl;
    else onDone();
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[var(--page-bg)] px-4 motion-safe:animate-[fade-up_300ms_ease-out]">
      <div role="dialog" aria-modal="true" aria-label="Add a payment method" className="w-full max-w-md rounded-lg bg-card p-6 shadow-pop">
        <span className="flex h-9 w-9 items-center justify-center rounded-md bg-accent/15 text-accent">
          <CreditCard className="h-5 w-5" />
        </span>
        <h2 className="mt-4 text-[18px] font-semibold tracking-tight">Add $20 to your wallet</h2>
        {!state || state.armed || confirming ? (
          <p className="mt-2 text-[14px] text-muted-foreground">{confirming ? "Confirming your payment…" : "One moment…"}</p>
        ) : state.available ? (
          <>
            {/* As few words as will do (owner, 25 Sep 2026): nothing is charged
                before customers, it can come back, and the one thing that
                happens on its own - the top-up - is said out loud. */}
            <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
              Nothing is spent until your customers turn up. Then it&apos;s $2 per active customer a month.
            </p>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              Not needed? Withdraw it within 30 days, before a customer uses it. Tops up $20 when it drops below $5.
            </p>
            <Button className="mt-5 w-full justify-center" disabled={busy} onClick={add}>
              <CreditCard className="h-4 w-4" /> {busy ? "Opening Dodo Payments…" : "Add $20"}
            </Button>
          </>
        ) : (
          <>
            <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
              Payments are not switched on here yet, so there is nothing to add.
            </p>
            <Button className="mt-5 w-full justify-center" onClick={onDone}>
              Go to my dashboard
            </Button>
          </>
        )}
        <ErrorLine text={error} />
      </div>
      <style>{`@keyframes fade-up{0%{opacity:0;transform:translateY(8px)}100%{opacity:1;transform:none}}`}</style>
    </div>
  );
}
