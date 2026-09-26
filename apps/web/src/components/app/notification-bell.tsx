"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { relativeTime } from "@/lib/time";
import { cn } from "@/lib/utils";

// THE BELL (23 Sep 2026), on every page of both the builder's app and the
// customer's dashboard - one Google account can be both, and the list is the
// person's, not the role's. Polled once a minute while the tab is visible,
// the same stance the old approvals badge took: a push channel is more than a
// handful of events a day needs.

type Item = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  critical: boolean;
  createdAt: string | number;
  readAt: string | number | null;
};

const POLL_MS = 60_000;

export function NotificationBell() {
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    function poll() {
      if (document.visibilityState !== "visible") return;
      fetch("/api/notifications")
        .then((r) => (r.ok ? (r.json() as Promise<{ items: Item[]; unread: number }>) : null))
        .then((b) => {
          if (live && b) {
            setItems(b.items);
            setUnread(b.unread);
          }
        })
        .catch(() => {});
    }
    poll();
    const id = setInterval(poll, POLL_MS);
    document.addEventListener("visibilitychange", poll);
    return () => {
      live = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", poll);
    };
  }, []);

  function markAllRead() {
    setUnread(0);
    setItems((all) => all.map((i) => ({ ...i, readAt: i.readAt ?? Date.now() })));
    void fetch("/api/notifications", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open && unread > 0) markAllRead();
        }}
        aria-label={unread > 0 ? `${unread} unread notifications` : "Notifications"}
        className="relative flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <Bell className="h-4 w-4" aria-hidden />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-accent px-1 text-[9px] font-semibold tabular-nums text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-80 overflow-hidden rounded-lg border border-border bg-card shadow-pop">
          <p className="border-b border-border px-3 py-2 text-[13px] font-semibold text-foreground">
            Notifications
          </p>
          {items.length === 0 ? (
            <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">Nothing yet.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {items.map((item) => {
                const inner = (
                  <>
                    <p
                      className={cn(
                        "text-[13px] leading-snug text-foreground",
                        item.readAt === null && "font-semibold",
                      )}
                    >
                      {item.critical && <span className="mr-1 text-err">●</span>}
                      {item.title}
                    </p>
                    {item.body && (
                      <p className="mt-0.5 line-clamp-2 break-words text-[12px] leading-relaxed text-muted-foreground group-focus-within:line-clamp-none group-hover:line-clamp-none">
                        {item.body}
                      </p>
                    )}
                    <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                      {relativeTime(item.createdAt)}
                    </p>
                  </>
                );
                return (
                  <li key={item.id} className="group border-b border-border last:border-b-0">
                    {item.href ? (
                      <Link
                        href={item.href}
                        onClick={() => setOpen(false)}
                        className="block px-3 py-2.5 hover:bg-muted"
                      >
                        {inner}
                      </Link>
                    ) : (
                      <div className="px-3 py-2.5">{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
