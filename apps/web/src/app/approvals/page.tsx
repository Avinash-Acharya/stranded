"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type ApprovalRow = {
  workflow_id: string;
  status: string;
  input_json: string;
  requested_by: string;
  decided_by: string | null;
  reason: string | null;
  reply: string | null;
  created_at: string;
  // Task 5 of the onboarding redesign: which agent DO this approval came
  // from - tagged server-side by /api/team/approvals' fan-out across every
  // agent in the team, not just the primary. Sent back on decide() so the
  // route knows which agent DO to target.
  agent_name: string;
};

export default function ApprovalsPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const [approvals, setApprovals] = useState<ApprovalRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  function load() {
    fetch("/api/team/approvals")
      .then((res) => res.json() as Promise<{ error?: string; approvals?: ApprovalRow[] }>)
      .then((data) => {
        if (data.error) setError(data.error);
        else setApprovals(data.approvals ?? []);
      })
      .catch(() => setError("Something went wrong — try again."));
  }

  function decide(workflowId: string, agentName: string, decision: "approved" | "rejected") {
    fetch(`/api/team/approvals/${workflowId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, agentName }),
    })
      .then((res) => res.json() as Promise<{ error?: string }>)
      .then((data) => {
        if (data.error) setError(data.error);
        else load();
      })
      .catch(() => setError("Something went wrong — try again."));
  }

  useEffect(() => {
    if (org) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org]);

  if (sessionPending || orgPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }
  if (!org) {
    router.push("/org");
    return null;
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Human in the loop"
        title="Approvals"
        action={
          <Button variant="outline" size="sm" onClick={load}>
            Refresh
          </Button>
        }
      />

      {error && (
        <p role="alert" className="font-mono text-xs text-red-700">
          {error}
        </p>
      )}
      {!approvals && !error && <p className="font-mono text-sm text-gray-500">Loading…</p>}
      {approvals?.length === 0 && (
        <Card className="p-8 text-center">
          <p className="font-mono text-sm text-gray-500">Nothing pending.</p>
        </Card>
      )}

      <div className="space-y-4">
        {approvals?.map((a) => {
          const input = JSON.parse(a.input_json) as { text: string };
          return (
            <Card key={a.workflow_id} hover className="p-5">
              <p className="mb-3 font-mono text-[11px] uppercase tracking-widest text-gray-500">
                {a.agent_name} · requested by {a.requested_by} at {a.created_at}
              </p>
              <blockquote className="mb-4 border-l-2 border-black bg-black/[0.03] px-4 py-3 font-serif italic leading-snug">
                &ldquo;{input.text}&rdquo;
              </blockquote>
              <div className="flex gap-3">
                <Button onClick={() => decide(a.workflow_id, a.agent_name, "approved")}>Approve</Button>
                <Button
                  variant="outline"
                  className="border-red-700 text-red-700 hover:bg-red-700 hover:text-white"
                  onClick={() => decide(a.workflow_id, a.agent_name, "rejected")}
                >
                  Reject
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </AppShell>
  );
}
