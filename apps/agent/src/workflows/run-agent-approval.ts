// KB §14 item 12 (approval path). Gates a member's `run_agent` MCP call
// behind an owner/admin decision. Confirmed via a throwaway spike (deleted,
// see the KB log for this block) that waitForApproval() works as an
// external-caller pattern with no other Cloudflare binding beyond this one -
// see §14c's standing rule to check the SDK before hand-rolling a state
// machine, which an earlier draft of this plan did and had to walk back.
import { AgentWorkflow } from "agents/workflows";
import type { AgentWorkflowEvent, AgentWorkflowStep } from "agents/workflows";
import type { StrandedAgent } from "../server";

interface RunAgentApprovalParams {
  text: string;
  requestedBy: string;
}

export class RunAgentApprovalWorkflow extends AgentWorkflow<StrandedAgent, RunAgentApprovalParams> {
  async run(event: AgentWorkflowEvent<RunAgentApprovalParams>, step: AgentWorkflowStep) {
    // Rejection throws WorkflowRejectedError, a timeout throws
    // WorkflowTimeoutError - both caught automatically by AgentWorkflow's own
    // error-reporting wrapper and delivered to StrandedAgent.onWorkflowError,
    // confirmed via the spike. 24h, not the KB's generic "months" ballpark:
    // run_agent is a same-day interactive request, not a long-lived workflow
    // approval.
    await this.waitForApproval(step, { timeout: "24 hours" });

    const reply = await step.do("run-agent-turn", async () =>
      this.agent.runApprovedTurn(event.payload.text, event.payload.requestedBy),
    );

    // Completion is NOT automatic (confirmed via spike) - onWorkflowComplete
    // only fires if the workflow explicitly reports it.
    await step.reportComplete({ reply });
    return { reply };
  }
}
