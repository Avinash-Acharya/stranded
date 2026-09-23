"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

// A value the builder pastes somewhere else (a callback URL), with a copy
// button. The step-by-step vendor guides that lived here are gone (owner,
// 23 Sep 2026): a general hint plus the callback URL, never a hardcoded menu
// path that differs from one vendor to the next.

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
