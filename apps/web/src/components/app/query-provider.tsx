"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

export function QueryProvider({ children }: { children: ReactNode }) {
  // Created once per browser session (useState initializer, not module
  // scope) - a module-level singleton would leak cached data across users
  // on the server-rendering path; per-mount is the pattern React Query's
  // own Next.js App Router docs use.
  const [client] = useState(() => new QueryClient());
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
