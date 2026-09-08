"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

export function QueryProvider({ children }: { children: ReactNode }) {
  // Created once per browser session (useState initializer, not module
  // scope) - a module-level singleton would leak cached data across users
  // on the server-rendering path; per-mount is the pattern React Query's
  // own Next.js App Router docs use. It survives client-side navigation
  // (this provider sits in the true root layout, not inside AppShell, which
  // remounts on every nav) - that persistence is what makes a query cache
  // useful here at all.
  //
  // A default staleTime, not the library's 0: most of what this app fetches
  // (team members, connections, memory, an agent's config) does not change
  // between one sidebar click and the next, so treating every mount as
  // immediately stale meant a silent background refetch on every single
  // navigation to a page you'd already loaded. 30s is short enough that a
  // real change (someone else's edit, this device's own mutation) shows up
  // on the next natural revisit, and every query that genuinely needs
  // something different - the 5s stage poll, the no-cache activity list -
  // already overrides it per call.
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000 },
        },
      }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
