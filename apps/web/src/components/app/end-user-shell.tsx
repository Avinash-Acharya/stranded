"use client";

import type { ReactNode } from "react";
import { CustomerShell } from "@/components/app/customer-shell";

// THE CUSTOMER'S ACCOUNT PAGES (pivot doc §1/§3, 15 Sep 2026), which since
// 18 Sep 2026 is one call into `CustomerShell` and nothing else.
//
// WHAT THIS FILE USED TO BE, and why keeping the name is worth a file: the
// per-customer dashboard's own shell, with its own navigation - the account
// rows and no agent. `CustomerAgentShell` was its twin with the agent's tabs
// and no account rows, and moving between the two swapped the entire
// sidebar. That is the "/dashboard feels redundant" report, diagnosed in
// `lib/customer-nav.ts`: with the two halves never on screen together,
// `/dashboard` was the only door between them.
//
// The gates that made this a separate component from the builder's
// `AppShell` in the first place have not changed and are worth keeping
// written down, because each one is a redirect a customer must NOT get:
//
//   - **Active organization.** `AppShell` redirects to `/org` when a session
//     has no active team. A customer HAS no team - that is what being a
//     customer is - so the same check would bounce every one of them into a
//     "create a team" screen for a product they did not come here to build on.
//   - **Setup gate.** `/onboarding` asks for a model key and a first agent.
//     Neither is a customer's to provide; the builder's key is what runs their
//     agent (BYOK), which is the whole arrangement.
//   - **Username gate.** A per-team display handle for a `member` row. A
//     customer has no `member` row and never will (pivot doc §7, and the
//     reason `plan.ts`'s people-per-team cap cannot count them).
//   - **Approvals poll.** Gates a team MEMBER's `run_agent` call behind an
//     owner/admin decision. There is no such relationship here.
//
// What is left is the one gate every signed-in surface needs - no session, go
// to `/login` and come back afterwards - and `CustomerShell` owns it.
//
// NO TEAM SWITCHER, still. A builder switches between teams they own and one
// is active at a time; a customer is a customer of all their builders
// simultaneously, so the dashboard shows every one at once and the concept of
// a "current" team never arises. What the sidebar does carry is an AGENT
// switcher, grouped by operator - a different question with a different
// answer.

export function EndUserShell({
  children,
  /** Accounts still waiting to be connected, badged on the agent's Setup row
   *  and on the closed mobile menu. */
  pendingConnections = 0,
}: {
  children: ReactNode;
  pendingConnections?: number;
}) {
  // No `agent` prop: an account page is not about one, so the sidebar shows
  // the remembered selection instead. See `resolveActiveCustomerAgent`.
  return <CustomerShell pendingConnections={pendingConnections}>{children}</CustomerShell>;
}
