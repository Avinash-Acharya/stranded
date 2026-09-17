"use client";

import type { ReactNode } from "react";
import { CustomerShell } from "@/components/app/customer-shell";

// ONE AGENT, FROM THE CUSTOMER'S SIDE (17 Sep 2026), which since 18 Sep 2026
// is `CustomerShell` told which agent the page is about.
//
// It was a whole second shell, drawing only this agent's tabs and replacing
// the account navigation entirely while you were inside one. That split is
// what made `/dashboard` a turnstile rather than a page - the full account of
// it is in `lib/customer-nav.ts`. The sidebar is continuous now: this agent's
// tabs on top, the account rows under them, everywhere.
//
// WHAT SURVIVED THE MERGE, because it was right:
//
//   - **Chat is the first row, and the landing tab.** What a customer came
//     for is the conversation; the accounts and the history exist to serve
//     it. A dashboard that opens on the setup for a thing rather than the
//     thing is how the setup becomes the product.
//   - **Which rows exist depends on what the operator granted.** Schedule and
//     Billing are drawn only when there is something behind them
//     (`customerAgentTabs`).
//   - **Our wordmark stays off these pages.** `CustomerShell` drops its
//     `topRight` mark inside an agent for exactly the reason this file used
//     to give: those pages belong to somebody else's product and we are the
//     substrate. One line under the composer is the whole of it.
//
// WHAT WENT: the "All your agents" link that used to sit under the agent's
// name. It was the only way back up, which is precisely the problem - the
// account rows are in the sidebar now, so going to your own connected
// accounts is a click rather than a trip through a page you did not want.

export function CustomerAgentShell({
  team,
  agent,
  children,
  /** Accounts still waiting to be connected, badged on the Connections row. Passed
   *  in rather than fetched here: only the pages that already load connection
   *  state know it, and a shell that fetched it on every tab would wake this
   *  customer's instance Durable Object on every navigation - including the
   *  ones where they are only reading. */
  pendingConnections = 0,
}: {
  team: string;
  agent: string;
  children: ReactNode;
  pendingConnections?: number;
}) {
  return (
    <CustomerShell agent={{ team, agent }} pendingConnections={pendingConnections}>
      {children}
    </CustomerShell>
  );
}
