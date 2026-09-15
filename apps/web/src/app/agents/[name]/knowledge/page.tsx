"use client";

import { AgentTabShell } from "@/components/app/agent-tab";
import { AgentKnowledge } from "@/components/app/agent-knowledge";
import { Card } from "@/components/ui/card";

// KNOWLEDGE REPLACED TEAM MEMORY IN THE NAVIGATION (15 Sep 2026), and the two
// are not the same thing - that distinction is a CLAUDE.md non-negotiable and
// survives this move intact.
//
// `/memory` was team memory: a four-rule write path, no vectors, facts an
// agent learned about the people it worked with. It belonged to the product
// this used to be, where a team shared a fleet of internal workers. A builder
// shipping an agent to customers has no team for it to remember.
//
// This is the other store entirely: documents the BUILDER ingests, chunked
// and embedded into Vectorize, retrieved by `search_knowledge`. Different
// physical store, different retrieval tool, and `isDurableFactCandidate`'s
// `retrievedText` gate keeps a retrieved passage from being paraphrased back
// into team memory as if a teammate had said it. Nothing here merges them;
// the nav simply stopped offering the one that no longer describes the
// product.

export default function AgentKnowledgePage() {
  return (
    <AgentTabShell
      tab="Knowledge"
      description="Documents this agent can search while it works. Ingested once, chunked and embedded — the agent pulls in what a task needs rather than carrying all of it in every prompt."
    >
      {(ctx) => (
        <Card className="p-6">
          <AgentKnowledge agentName={ctx.name} canManage={ctx.canManage} />
        </Card>
      )}
    </AgentTabShell>
  );
}
