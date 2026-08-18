"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { TeamNav } from "../team-nav";

type ApprovalRow = {
  workflow_id: string;
  status: string;
  input_json: string;
  requested_by: string;
  decided_by: string | null;
  reason: string | null;
  reply: string | null;
  created_at: string;
};

export default function ApprovalsPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [approvals, setApprovals] = useState<ApprovalRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  function load() {
    fetch("/api/team/approvals")
      .then((res) => res.json() as Promise<{ error?: string; approvals?: ApprovalRow[] }>)
      .then((data) => {
        if (data.error) setError(data.error);
        else setApprovals(data.approvals ?? []);
      });
  }

  function decide(workflowId: string, decision: "approved" | "rejected") {
    fetch(`/api/team/approvals/${workflowId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision }),
    })
      .then((res) => res.json() as Promise<{ error?: string }>)
      .then((data) => {
        if (data.error) setError(data.error);
        else load();
      });
  }

  useEffect(() => {
    if (session) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  if (isPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }

  return (
    <main>
      <TeamNav />
      <h1>Approvals</h1>
      <button onClick={load}>Refresh</button>
      {error && <p role="alert">{error}</p>}
      {!approvals && !error && <p>Loading…</p>}
      {approvals?.length === 0 && <p>Nothing pending.</p>}
      <ul>
        {approvals?.map((a) => {
          const input = JSON.parse(a.input_json) as { text: string };
          return (
            <li key={a.workflow_id}>
              requested by {a.requested_by} at {a.created_at}
              <br />
              &quot;{input.text}&quot;
              <br />
              <button onClick={() => decide(a.workflow_id, "approved")}>Approve</button>{" "}
              <button onClick={() => decide(a.workflow_id, "rejected")}>Reject</button>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
