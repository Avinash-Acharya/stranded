"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

// Knowledge ingestion (Tier 1, pivot doc §9), the builder's side of it.
//
// THREE TABS BECAUSE THERE ARE THREE ANSWERS TO "WHERE IS IT". The pivot doc
// names this as the thing worth borrowing from Pickaxe, in exactly these
// words: "knowledge ingestion that is genuinely easy (paste text, upload a
// file, point at a URL)". The whole feature is worth as much as the least
// friction on that list - a builder with a Notion page, a PDF handbook and a
// paragraph in their head should not have to convert any of them into
// whichever one form we accept.
//
// "Indexing is not instant" is stated, not spun. Vectorize applies mutations
// asynchronously and publishes no interval, so a progress bar here would be an
// animation over a number nobody knows. Saying it plainly costs one line and
// is the difference between a builder waiting and a builder filing a bug.

type KnowledgeDoc = {
  id: string;
  title: string;
  source_kind: string;
  source_ref: string | null;
  char_count: number;
  chunk_count: number;
  created_at: string;
  preview: string;
};

type KnowledgeResponse = {
  documents?: KnowledgeDoc[];
  limits?: { maxDocs: number; maxChars: number };
  error?: string;
};

type Tab = "text" | "file" | "url";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "text", label: "Paste text" },
  { id: "file", label: "Upload a file" },
  { id: "url", label: "From a URL" },
];

const SOURCE_LABEL: Record<string, string> = {
  text: "Pasted",
  file: "File",
  url: "URL",
};

function formatChars(n: number): string {
  return n >= 1000 ? `${Math.round(n / 1000)}k chars` : `${n} chars`;
}

export function AgentKnowledge({ agentName, canManage }: { agentName: string; canManage: boolean }) {
  const queryClient = useQueryClient();
  const queryKey = ["agent-knowledge", agentName];
  const [tab, setTab] = useState<Tab>("text");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data, isPending, error } = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/knowledge`);
      const body = (await res.json()) as KnowledgeResponse;
      if (!res.ok || body.error) throw new Error(body.error ?? "Could not load knowledge.");
      return body;
    },
  });

  const add = useMutation({
    mutationFn: async (body: BodyInit | null) => {
      const isForm = body instanceof FormData;
      const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/knowledge`, {
        method: "POST",
        // A FormData body must set its own content-type, boundary included -
        // naming it here produces a boundary-less header and an unparseable
        // upload.
        headers: isForm ? undefined : { "content-type": "application/json" },
        body,
      });
      const json = (await res.json()) as { error?: string; document?: KnowledgeDoc };
      if (!res.ok || json.error) throw new Error(json.error ?? "Could not add that.");
      return json.document as KnowledgeDoc;
    },
    onSuccess: (doc) => {
      setText("");
      setUrl("");
      setTitle("");
      if (fileRef.current) fileRef.current.value = "";
      setMessage({
        kind: "ok",
        text: `Added "${doc.title}" — ${doc.chunk_count} passages. Indexing runs in the background and can take a minute before searches find it.`,
      });
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => {
      setMessage({ kind: "err", text: err instanceof Error ? err.message : "Could not add that." });
    },
  });

  const remove = useMutation({
    mutationFn: async (docId: string) => {
      const res = await fetch(
        `/api/team/agent/${encodeURIComponent(agentName)}/knowledge/${encodeURIComponent(docId)}`,
        { method: "DELETE" },
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok || json.error) throw new Error(json.error ?? "Could not remove that.");
    },
    onSuccess: () => {
      setMessage(null);
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => {
      setMessage({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not remove that.",
      });
    },
  });

  function submit() {
    setMessage(null);
    if (tab === "text") {
      if (!text.trim()) return;
      add.mutate(JSON.stringify({ text, title: title.trim() || undefined }));
      return;
    }
    if (tab === "url") {
      if (!url.trim()) return;
      add.mutate(JSON.stringify({ url: url.trim(), title: title.trim() || undefined }));
      return;
    }
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setMessage({ kind: "err", text: "Choose a file first." });
      return;
    }
    const form = new FormData();
    form.set("file", file);
    if (title.trim()) form.set("title", title.trim());
    add.mutate(form);
  }

  const docs = data?.documents ?? [];
  const limits = data?.limits;
  const atCap = limits ? docs.length >= limits.maxDocs : false;

  return (
    <div className="space-y-6">
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Reference material this agent can search while it works — handbooks, policies, product
        docs. It is stored per agent, so every conversation with it sees the same documents,
        including visitors on its public page. It is separate from team memory, which is what the
        agent learns from your conversations.
      </p>

      {isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : error ? (
        <p role="alert" className="text-[13px] leading-relaxed text-err">
          {error instanceof Error ? error.message : "Could not load knowledge."}
        </p>
      ) : docs.length === 0 ? (
        <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground">
          No documents yet. This agent answers from its instructions alone.
        </p>
      ) : (
        <ul className="space-y-2">
          {docs.map((doc) => (
            <li
              key={doc.id}
              className="flex items-start gap-3 rounded-md border border-border bg-sunken px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-foreground">{doc.title}</p>
                <p className="mt-0.5 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                  {SOURCE_LABEL[doc.source_kind] ?? doc.source_kind} · {formatChars(doc.char_count)}{" "}
                  · {doc.chunk_count} passages
                </p>
                {doc.source_ref && (
                  <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
                    {doc.source_ref}
                  </p>
                )}
                <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">
                  {doc.preview}
                </p>
              </div>
              {canManage && (
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(doc.id)}
                >
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canManage && (
        <div className="rounded-md border border-border p-4">
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Add knowledge">
            {TABS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={tab === entry.id}
                onClick={() => {
                  setTab(entry.id);
                  setMessage(null);
                }}
                className={
                  "rounded-md px-3 py-1.5 font-mono text-[11px] uppercase tracking-widest transition-colors " +
                  (tab === entry.id
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground")
                }
              >
                {entry.label}
              </button>
            ))}
          </div>

          <div className="mt-4 space-y-3">
            {tab === "text" && (
              <Field
                label="Text"
                hint={
                  limits
                    ? `Up to ${limits.maxChars.toLocaleString()} characters per document.`
                    : undefined
                }
              >
                <Textarea
                  rows={6}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Paste a policy, a runbook, an FAQ…"
                />
              </Field>
            )}
            {tab === "file" && (
              <Field
                label="File"
                hint="PDF, Word, spreadsheets, HTML, Markdown, CSV and plain text."
              >
                <input
                  ref={fileRef}
                  type="file"
                  className="block w-full font-mono text-[12px] text-muted-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-muted file:px-3 file:py-1.5 file:font-mono file:text-[11px] file:uppercase file:tracking-widest file:text-foreground"
                />
              </Field>
            )}
            {tab === "url" && (
              <Field label="URL" hint="Must be https. The page is fetched once, not re-checked.">
                <Input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.com/handbook"
                />
              </Field>
            )}

            <Field label="Title" hint="Optional — taken from the document if you leave it blank.">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Refund policy"
              />
            </Field>

            {message && (
              <p
                role={message.kind === "err" ? "alert" : "status"}
                className={
                  "text-[13px] leading-relaxed " +
                  (message.kind === "err" ? "text-err" : "text-muted-foreground")
                }
              >
                {message.text}
              </p>
            )}

            {atCap && (
              <p className="text-[13px] leading-relaxed text-warn">
                This agent is at its {limits?.maxDocs}-document limit. Remove one to add another.
              </p>
            )}

            <Button
              type="button"
              size="sm"
              onClick={submit}
              disabled={add.isPending || atCap}
            >
              {add.isPending ? "Adding…" : "Add document"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
