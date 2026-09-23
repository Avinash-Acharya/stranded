"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

// HAND-HOLDING, WRITTEN BY US (23 Sep 2026). The model decides WHICH guide
// to show; it never writes the steps, because a model asked how to get a
// vendor's token invents menus that do not exist. These are fixed, checked
// against the providers' own pages where we name a page, and generic where a
// vendor's settings differ from one product to the next.

export type LlmGuideProvider = "anthropic" | "openai" | "openrouter" | "custom";

export function GuideSteps({ steps, className }: { steps: ReactNode[]; className?: string }) {
  return (
    <ol className={cn("space-y-2", className)}>
      {steps.map((step, i) => (
        <li key={i} className="flex gap-3 text-[14px] leading-relaxed text-foreground/85">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted font-mono text-[11px] text-muted-foreground">
            {i + 1}
          </span>
          <span className="min-w-0">{step}</span>
        </li>
      ))}
    </ol>
  );
}

function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-2">
      {children}
    </a>
  );
}

export function CopyValue({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="mt-1 flex items-center gap-2">
      <code className="min-w-0 truncate rounded-md bg-muted px-2 py-1 font-mono text-[12px]">{value}</code>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
        className="inline-flex shrink-0 items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground"
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? "Copied" : "Copy"}
      </button>
    </span>
  );
}

export const LLM_PROVIDER_LABEL: Record<LlmGuideProvider, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  openrouter: "OpenRouter",
  custom: "Another provider",
};

export function llmGuide(provider: LlmGuideProvider): ReactNode[] {
  switch (provider) {
    case "anthropic":
      return [
        <>Open <Ext href="https://console.anthropic.com/settings/keys">console.anthropic.com → API keys</Ext> and sign in.</>,
        <>Press <b>Create Key</b> and name it &quot;Stranded&quot;.</>,
        <>Copy the key (it starts with <code className="font-mono text-[12px]">sk-ant-</code>) - it is only shown once. The account needs some credit under Billing.</>,
      ];
    case "openai":
      return [
        <>Open <Ext href="https://platform.openai.com/api-keys">platform.openai.com → API keys</Ext> and sign in.</>,
        <>Press <b>Create new secret key</b> and name it &quot;Stranded&quot;.</>,
        <>Copy the key (it starts with <code className="font-mono text-[12px]">sk-</code>). The account needs a payment method under Billing.</>,
      ];
    case "openrouter":
      return [
        <>Open <Ext href="https://openrouter.ai/settings/keys">openrouter.ai → Keys</Ext> and sign in.</>,
        <>Press <b>Create Key</b> and name it &quot;Stranded&quot;.</>,
        <>Copy the key (it starts with <code className="font-mono text-[12px]">sk-or-</code>). Free models work with no credit, which makes this the quickest way to try things.</>,
      ];
    case "custom":
      return [
        <>Any provider with an OpenAI-compatible API works (Together, Fireworks, DeepSeek, Groq, your own server).</>,
        <>Find its base URL in their docs - it usually ends in <code className="font-mono text-[12px]">/v1</code>.</>,
        <>Create an API key in their dashboard. You will paste the URL first, then the key.</>,
      ];
  }
}

export function oauthAppGuide(label: string, callbackUrl: string): ReactNode[] {
  return [
    <>Open {label}&apos;s developer settings and create a new OAuth app (some call it an &quot;OAuth application&quot;, an &quot;integration&quot; or a &quot;client&quot;).</>,
    <>Name it after your agent. If it asks for a homepage, use <code className="font-mono text-[12px]">https://stranded.page</code>.</>,
    <>
      Paste this as the redirect (callback) URL:
      <CopyValue value={callbackUrl} />
    </>,
    <>Save it, copy the <b>Client ID</b>, then generate a <b>Client secret</b> and copy that too.</>,
    <>Press the button below and paste them one at a time. Then you approve access on {label}&apos;s own screen.</>,
  ];
}

export function tokenGuide(label: string): ReactNode[] {
  return [
    <>Sign in to {label} and open your account or workspace settings.</>,
    <>Look for <b>API keys</b>, <b>Personal access tokens</b> or a <b>Developer</b> section.</>,
    <>Create a token with only the access this job needs, and name it &quot;Stranded&quot;.</>,
    <>Copy it - most vendors only show it once - and paste it below.</>,
  ];
}

export function customServerGuide(label: string): ReactNode[] {
  return [
    <>Search {label}&apos;s docs for &quot;MCP server&quot;. You are looking for an <code className="font-mono text-[12px]">https://</code> address, often ending in <code className="font-mono text-[12px]">/mcp</code> or <code className="font-mono text-[12px]">/sse</code>.</>,
    <>Paste it below. If the server wants a token, paste that next - or leave it empty and we will find out what it needs.</>,
  ];
}

export function imapGuide(): ReactNode[] {
  return [
    <>This reads a mailbox (it never sends). You need an <b>app password</b>, not your normal one - and it can read and send everything in that mailbox, so use a mailbox made for this if you can.</>,
    <>
      Gmail: turn on 2-Step Verification, then open{" "}
      <Ext href="https://myaccount.google.com/apppasswords">myaccount.google.com/apppasswords</Ext> and create one
      named &quot;Stranded&quot;. Host <code className="font-mono text-[12px]">imap.gmail.com</code>, port{" "}
      <code className="font-mono text-[12px]">993</code>.
    </>,
    <>Other providers: search &quot;&lt;your provider&gt; IMAP app password&quot;. Outlook and Microsoft 365 do not allow this.</>,
  ];
}
