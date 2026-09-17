import { redirect } from "next/navigation";
import { DEFAULT_CUSTOMER_TAB } from "@/lib/customer-nav";

// `/dashboard/a/<team>/<agent>` was the single scrolling page that became four
// tabs (lib/customer-nav.ts). It stays as a redirect rather than a 404 because
// it is the shape of every link that already exists - the Manage button on the
// dashboard, a bookmark, the address bar of anybody who shortens the URL - and
// the destination is a real page either way.
//
// A server redirect, not a client one: there is nothing to render first, and a
// `useEffect` bounce would flash the shell before moving. Nothing here carries
// a query string, which is the one thing a redirect would eat.
export default async function CustomerAgentIndexPage({
  params,
}: {
  params: Promise<{ team: string; agent: string }>;
}) {
  const { team, agent } = await params;
  redirect(
    `/dashboard/a/${encodeURIComponent(team)}/${encodeURIComponent(agent)}/${DEFAULT_CUSTOMER_TAB}`,
  );
}
