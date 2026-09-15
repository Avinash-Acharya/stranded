import { redirect } from "next/navigation";
import { DEFAULT_AGENT_TAB } from "@/lib/agent-nav";

// `/agents/<name>` was the eleven-card page that became seven tabs
// (lib/agent-nav.ts). It stays as a redirect rather than a 404 because it is
// the shape of every link that already exists - the agent list that used to
// be here, the connections overview, an old bookmark, the address bar of
// anybody who types it - and the destination is a real page either way.
//
// A server redirect, not a client one: there is nothing to render first, and
// a `useEffect` bounce would flash the shell before moving.
export default async function AgentIndexPage({
  params,
}: {
  params: Promise<{ name: string }>;
}) {
  const { name } = await params;
  redirect(`/agents/${encodeURIComponent(name)}/${DEFAULT_AGENT_TAB}`);
}
