"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ExternalLink, KeyRound, Lock, Plug, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { SuccessTick } from "@/components/ui/success-tick";
import {
  GuideSteps,
  LLM_PROVIDER_LABEL,
  customServerGuide,
  imapGuide,
  llmGuide,
  oauthAppGuide,
  tokenGuide,
  type LlmGuideProvider,
} from "@/components/app/connect-guides";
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

const PREFERRED: Partial<Record<LlmGuideProvider, string>> = {
  anthropic: "claude-sonnet-5",
  openai: "gpt-5.6-terra",
  openrouter: "openai/gpt-oss-20b:free",
};

/** The one card with no model behind it: the agent cannot think until it has
 *  a key, so this step is scripted. */
export function BrainCard({ onSaved }: { onSaved: (model: string) => void }) {
  const { requestSecure } = useSetup();
  const [provider, setProvider] = useState<LlmGuideProvider | null>(null);
  const [done, setDone] = useState<string | null>(null);

  function ask(p: LlmGuideProvider) {
    setProvider(p);
    const fields: SecureField[] = [
      ...(p === "custom"
        ? [{ key: "baseURL", label: "Base URL", placeholder: "https://api.example.com/v1" }]
        : []),
      { key: "apiKey", label: `${LLM_PROVIDER_LABEL[p]} API key`, secret: true, placeholder: "Paste the key" },
    ];
    requestSecure({
      title: `${LLM_PROVIDER_LABEL[p]} key`,
      fields,
      submit: async (v) => {
        const query =
          p === "custom" ? `provider=${p}&baseURL=${encodeURIComponent(v.baseURL ?? "")}` : `provider=${p}`;
        const modelsRes = await fetch(`/api/team/models?${query}`, { headers: { "X-Llm-Api-Key": v.apiKey } });
        const models = (await modelsRes.json().catch(() => ({}))) as { models?: { id: string }[]; error?: string };
        if (!modelsRes.ok || !models.models?.length) {
          return models.error ?? "That key did not work - check it and paste it again.";
        }
        const pool = p === "openrouter" ? models.models.filter((m) => m.id.endsWith(":free")) : models.models;
        const preferred = PREFERRED[p];
        const model =
          (preferred && pool.some((m) => m.id === preferred) ? preferred : undefined) ??
          pool[0]?.id ??
          models.models[0].id;
        const res = await fetch("/api/team/credential", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            p === "custom"
              ? { provider: p, apiKey: v.apiKey, model, baseURL: v.baseURL }
              : { provider: p, apiKey: v.apiKey, model },
          ),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) return data.error ?? "Could not save the key.";
        setDone(model);
        onSaved(model);
        return null;
      },
    });
  }

  if (done) {
    return (
      <SetupCardFrame icon={<Sparkles className="h-4 w-4" />} title="Brain connected" done>
        <p className="text-[14px] leading-relaxed text-muted-foreground">
          Thinking with <span className="font-mono text-[13px] text-foreground">{done}</span>. You can
          switch models any time in Settings.
        </p>
      </SetupCardFrame>
    );
  }

  return (
    <SetupCardFrame icon={<Sparkles className="h-4 w-4" />} title="Give me a brain">
      <p className="mb-3 text-[14px] leading-relaxed text-muted-foreground">
        Where should my thinking come from? Your key is encrypted, used only for your agents, and never
        shown again.
      </p>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(LLM_PROVIDER_LABEL) as LlmGuideProvider[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => ask(p)}
            className={cn(
              "rounded-md px-3 py-1.5 text-[13px] transition-colors",
              provider === p ? "bg-foreground text-background" : "bg-muted text-foreground hover:bg-elevated",
            )}
          >
            {LLM_PROVIDER_LABEL[p]}
          </button>
        ))}
      </div>
      {provider && <GuideSteps steps={llmGuide(provider)} className="mt-4" />}
      {provider && (
        <p className="mt-3 flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Lock className="h-3.5 w-3.5" /> Paste it in the box below - it is locked while you do.
        </p>
      )}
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
  const { agentName, requestSecure, receipt, markStep, celebrate } = useSetup();
  const [conns, setConns] = useState<Connections | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [useOAuthApp, setUseOAuthApp] = useState(false);
  const [customUrl, setCustomUrl] = useState("");

  useEffect(() => {
    void readConnections(agentName).then(setConns);
  }, [agentName]);

  // Which of three things this is: the IMAP inbox, a catalog vendor (by id,
  // or by name when the model passed null for one that is in the catalog),
  // or a server that is not in the catalog at all.
  const imap = vendorId === "imap" ? conns?.bucketA?.find((a) => a.id === "imap") : undefined;
  const vendor =
    conns?.bucketB?.find((b) => b.id === vendorId) ??
    (vendorId === null
      ? conns?.bucketB?.find((b) => b.label.toLowerCase() === label.toLowerCase())
      : undefined);
  const isDone = connected || Boolean(imap?.connected) || Boolean(vendor?.connected && !vendor.broken);

  async function succeed() {
    setConnected(true);
    celebrate();
    await markStep("tools", "done");
    receipt(`✓ ${label} connected.`);
  }

  async function isVendorConnected(id: string): Promise<boolean> {
    const fresh = await readConnections(agentName);
    setConns(fresh);
    return Boolean(fresh.bucketB?.find((b) => b.id === id)?.connected);
  }

  /** POST something that may answer with an OAuth URL, and follow it in a
   *  popup. Returns an error to show, or null. */
  async function connectVia(path: string, body: Record<string, unknown>, id: string | null, popup: Window | null) {
    const res = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, agentName }),
    });
    const data = (await res.json().catch(() => ({}))) as { authUrl?: string; error?: string; id?: string };
    if (!res.ok || data.error) {
      popup?.close();
      return data.error ?? "That did not connect.";
    }
    const target = id ?? data.id ?? null;
    if (data.authUrl) {
      const ok = await runOAuthPopup(popup, data.authUrl, () =>
        target ? isVendorConnected(target) : readConnections(agentName).then((c) => {
          setConns(c);
          return Boolean(c.bucketB?.find((b) => b.label === label && b.connected));
        }),
      );
      if (!ok) return "The sign-in window closed before it finished. Press Connect to try again.";
    } else {
      popup?.close();
    }
    await succeed();
    return null;
  }

  async function oneClick(v: BucketB) {
    setBusy(true);
    setError(null);
    const popup = openBlankPopup();
    const err = await connectVia("/api/team/mcp/connect", { id: v.id }, v.id, popup);
    // A catalog vendor that takes a pasted token names the credential it is
    // missing; collect it in the locked input and try again.
    const missing = err?.match(/No credential stored for "([^"]+)"/)?.[1];
    const entry = missing ? conns?.bucketA?.find((a) => a.id === missing) : undefined;
    setBusy(false);
    if (entry) {
      askToken(v, entry);
      return;
    }
    setError(err);
  }

  function askToken(v: BucketB, entry: BucketA) {
    requestSecure({
      title: `${v.label} token`,
      fields: fieldsFor(entry),
      submit: async (values) => {
        const res = await fetch("/api/team/credential", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ provider: entry.id, ...values }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) return data.error ?? "That token did not work.";
        return connectVia("/api/team/mcp/connect", { id: v.id }, v.id, null);
      },
    });
  }

  function askOAuthApp(v: BucketB | null, url?: string) {
    requestSecure({
      title: `${label} OAuth app`,
      fields: [
        { key: "clientId", label: "Client ID", placeholder: "Paste the client ID" },
        { key: "clientSecret", label: "Client secret", secret: true, placeholder: "Paste the client secret" },
      ],
      submit: async (values) => {
        const popup = openBlankPopup();
        return v
          ? connectVia("/api/team/mcp/oauth-app", { id: v.id, ...values }, v.id, popup)
          : connectVia("/api/team/mcp/custom", { name: label, url, ...values }, null, popup);
      },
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

  function askCustom() {
    let serverUrl = "";
    requestSecure({
      title: `${label} MCP server`,
      fields: [
        { key: "url", label: "Server URL", placeholder: "https://…/mcp" },
        { key: "token", label: "Token (leave empty if it has none)", secret: true, optional: true },
      ],
      submit: async (values) => {
        serverUrl = values.url.trim();
        const popup = values.token ? null : openBlankPopup();
        const err = await connectVia(
          "/api/team/mcp/custom",
          { name: label, url: serverUrl, token: values.token || undefined },
          null,
          popup,
        );
        if (err && !values.token) {
          // No token and no automatic sign-in: the server most likely wants
          // an OAuth app of the builder's own.
          setUseOAuthApp(true);
          setCustomUrl(serverUrl);
        }
        return err;
      },
    });
  }

  if (!conns) {
    return (
      <SetupCardFrame icon={<Plug className="h-4 w-4" />} title={`Connect ${label}`}>
        <p className="text-[14px] text-muted-foreground">Checking what {label} needs…</p>
      </SetupCardFrame>
    );
  }

  if (isDone) {
    return (
      <SetupCardFrame icon={<Plug className="h-4 w-4" />} title={`${label} connected`} done>
        <p className="text-[14px] leading-relaxed text-muted-foreground">{reason}</p>
      </SetupCardFrame>
    );
  }

  const callbackUrl = conns.callbackUrl ?? "";
  let body: ReactNode;
  if (imap) {
    body = (
      <>
        <GuideSteps steps={imapGuide()} />
        <Button className="mt-4" onClick={() => askImap(imap)}>
          <KeyRound className="h-4 w-4" /> Enter mailbox details
        </Button>
      </>
    );
  } else if (vendor && vendor.needsOAuthApp && !vendor.hasOAuthApp) {
    body = (
      <>
        <GuideSteps steps={oauthAppGuide(vendor.label, callbackUrl)} />
        <Button className="mt-4" onClick={() => askOAuthApp(vendor)}>
          <KeyRound className="h-4 w-4" /> Paste client ID and secret
        </Button>
      </>
    );
  } else if (vendor) {
    body = (
      <>
        <p className="text-[14px] leading-relaxed text-muted-foreground">
          One click. A {vendor.label} window opens, you approve access there, and you are back here.
        </p>
        <Button className="mt-4" disabled={busy} onClick={() => oneClick(vendor)}>
          <Plug className="h-4 w-4" /> {busy ? "Waiting for approval…" : `Connect ${vendor.label}`}
        </Button>
        {!vendor.connected && <TokenFallbackNote label={vendor.label} />}
      </>
    );
  } else if (useOAuthApp) {
    body = (
      <>
        <p className="mb-3 text-[14px] leading-relaxed text-muted-foreground">
          That server wants an OAuth app of your own. Here is how:
        </p>
        <GuideSteps steps={oauthAppGuide(label, callbackUrl)} />
        <Button className="mt-4" onClick={() => askOAuthApp(null, customUrl)}>
          <KeyRound className="h-4 w-4" /> Paste client ID and secret
        </Button>
      </>
    );
  } else {
    body = (
      <>
        <GuideSteps steps={customServerGuide(label)} />
        <Button className="mt-4" onClick={askCustom}>
          <KeyRound className="h-4 w-4" /> Paste the server URL
        </Button>
        <details className="mt-3 text-[13px] text-muted-foreground">
          <summary className="cursor-pointer">How do I get a token for it?</summary>
          <GuideSteps steps={tokenGuide(label)} className="mt-2" />
        </details>
      </>
    );
  }

  return (
    <SetupCardFrame icon={<Plug className="h-4 w-4" />} title={`Connect ${label}`}>
      <p className="mb-3 text-[14px] leading-relaxed text-foreground/80">{reason}</p>
      {body}
      <ErrorLine text={error} />
    </SetupCardFrame>
  );
}

function TokenFallbackNote({ label }: { label: string }) {
  return (
    <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
      If {label} asks for a token instead, the box below locks and asks for it.
    </p>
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
  const { agentName, receipt, markStep, celebrate } = useSetup();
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
    await markStep("customers", "done");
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
      setCategory((v) => v || cfg.category || "");
      setDescription((v) => v || cfg.description || "");
      setPricingNote((v) => v || cfg.pricingNote || "");
      if (!cfg.description) {
        const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/listing-draft`, { method: "POST" });
        const body = (await res.json().catch(() => ({}))) as {
          draft?: { category: string; description: string; pricingNote: string };
        };
        if (!cancelled && body.draft) {
          setCategory((v) => v || body.draft!.category);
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
          <Input value={category} maxLength={40} onChange={(e) => { setCategory(e.target.value); setSaved(false); }} placeholder="Support" />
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
