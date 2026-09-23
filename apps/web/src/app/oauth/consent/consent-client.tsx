"use client";

import { useState } from "react";
import { AuthShell } from "@/components/app/auth-shell";
import { Button } from "@/components/ui/button";

export default function ConsentClient({
  consentCode,
  clientName,
  redirectHosts,
}: {
  consentCode: string | null;
  clientName: string;
  redirectHosts: string[];
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(accept: boolean) {
    if (!consentCode) return;
    setPending(true);
    setError(null);
    const res = await fetch("/api/auth/oauth2/consent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ accept, consent_code: consentCode }),
    });
    const body = (await res.json().catch(() => ({}))) as { redirectURI?: string; message?: string };
    if (!res.ok || !body.redirectURI) {
      setError(body.message ?? "This request has expired. Start the connection again from your editor.");
      setPending(false);
      return;
    }
    window.location.href = body.redirectURI;
  }

  return (
    <AuthShell crossLinkHref="/overview" crossLinkLabel="Cancel">
      <p className="mb-1 text-[13px] text-muted-foreground">Connect an application</p>
      <h1 className="mb-6 font-sans text-3xl font-thin tracking-tight">{clientName}</h1>
      {!consentCode ? (
        <p className="text-[13px] text-err">This link is missing its consent code. Start again from your editor.</p>
      ) : (
        <>
          <p className="mb-3 text-[13px] leading-relaxed">
            This application wants to use your Stranded agents on your behalf: run them, read their
            activity and search their knowledge. It will act with your accounts.
          </p>
          <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
            It will be sent to{" "}
            <span className="font-mono text-foreground">{redirectHosts.join(", ") || "an unknown address"}</span>.
            Only allow this if you started the connection from your own editor just now.
          </p>
          {error && (
            <p role="alert" className="mb-4 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] text-err">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <Button type="button" className="flex-1" disabled={pending} onClick={() => decide(true)}>
              Allow
            </Button>
            <Button type="button" variant="outline" className="flex-1" disabled={pending} onClick={() => decide(false)}>
              Deny
            </Button>
          </div>
        </>
      )}
    </AuthShell>
  );
}
