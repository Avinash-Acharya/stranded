"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Trash2 } from "lucide-react";
import { CustomerAgentShell } from "@/components/app/customer-agent-shell";
import { PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { LocalTime } from "@/components/app/local-time";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBytes } from "@/lib/uploads";
import { customerFileHref, customerFilesQueryKey, type CustomerFiles } from "@/lib/customer-files";
import { cn } from "@/lib/utils";

// WHAT THIS AGENT HAS MADE FOR YOU (30 Sep 2026). Files the agent wrote into
// this customer's own copy - reports, CSVs, drafts - kept until they delete
// them. The storage has a ceiling (WORKSPACE_MAX_BYTES on the agent Worker);
// at the ceiling the agent is refused new files and tells them to come here,
// so the bar and the Delete buttons are the point of the page.

export default function CustomerAgentFilesPage() {
  const params = useParams<{ team: string; agent: string }>();
  const team = params.team;
  const agent = params.agent;
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<string | null>(null);

  const query = useQuery({
    queryKey: customerFilesQueryKey(team, agent),
    queryFn: async (): Promise<CustomerFiles> => {
      const res = await fetch(`/api/me/files?${new URLSearchParams({ team, agent })}`);
      const body = (await res.json()) as CustomerFiles & { error?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "Could not load your files.");
      return body;
    },
  });

  const remove = useMutation({
    mutationFn: async (path: string) => {
      const res = await fetch("/api/me/files", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ team, agent, path }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "That file was not deleted.");
    },
    onSuccess: () => {
      setConfirming(null);
      void queryClient.invalidateQueries({ queryKey: customerFilesQueryKey(team, agent) });
    },
  });

  const data = query.data;
  const share = data ? Math.min(1, data.usedBytes / data.maxBytes) : 0;
  const full = data ? data.usedBytes >= data.maxBytes : false;

  return (
    <CustomerAgentShell team={team} agent={agent}>
      <PageHeader
        eyebrow="This agent"
        title="Files"
        description="Files this agent made for you. Only you can see them, and they stay until you delete them."
      />

      <PageBody>
        {query.isPending && <Skeleton className="h-40 w-full" />}
        {query.error && (
          <p role="alert" className="text-[13px] leading-relaxed text-err">
            {(query.error as Error).message}
          </p>
        )}

        {data && (
          <>
            <Card className="p-5">
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="text-muted-foreground">Storage</span>
                <span className="font-mono tabular-nums">
                  {formatBytes(data.usedBytes)} of {formatBytes(data.maxBytes)}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn("h-full rounded-full", full ? "bg-err" : share > 0.8 ? "bg-warn" : "bg-foreground")}
                  style={{ width: `${share * 100}%` }}
                />
              </div>
              {full && (
                <p className="mt-3 text-[13px] leading-relaxed text-err">
                  Full. The agent can&apos;t make new files for you until you delete some.
                </p>
              )}
            </Card>

            <SectionHeader label="Your files" />
            <Card className="divide-y divide-border">
              {data.files.length === 0 && (
                <p className="p-5 text-[13px] leading-relaxed text-muted-foreground">
                  Nothing yet. Ask the agent for a report, a list or a CSV and it will appear here.
                </p>
              )}
              {data.files.map((file) => (
                <div key={file.path} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px]">{file.name}</p>
                    <p className="text-[12px] text-muted-foreground">
                      {formatBytes(file.size)} · <LocalTime value={file.updatedAt} style="date" />
                    </p>
                  </div>
                  {confirming === file.path ? (
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] text-muted-foreground">Delete it?</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(file.path)}
                      >
                        Delete
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <a
                        href={customerFileHref(team, agent, file.path)}
                        download={file.name}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-muted-foreground hover:text-foreground"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden />
                        Download
                      </a>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Delete ${file.name}`}
                        onClick={() => setConfirming(file.path)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </Card>
            {remove.error && (
              <p role="alert" className="text-[13px] leading-relaxed text-err">
                {(remove.error as Error).message}
              </p>
            )}
          </>
        )}
      </PageBody>
    </CustomerAgentShell>
  );
}
