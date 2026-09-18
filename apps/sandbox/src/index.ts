import { WorkerEntrypoint } from "cloudflare:workers";
import { getSandbox, Sandbox } from "@cloudflare/sandbox";
import {
  EXEC_TIMEOUT_MS,
  MAX_OUTPUT_BYTES,
  SLEEP_AFTER,
  buildArgv,
  rejectReason,
  truncationNote,
  type RunCodeInput,
  type RunCodeResult,
} from "./run-code";

// STRANDED-SANDBOX: code execution, in its own Worker on purpose.
//
// Tier 2 of the pivot doc's roadmap (§9), on the `@cloudflare/sandbox@next`
// line (1.0 preview) that Cloudflare recommends for new projects.
//
// WHY A SEPARATE WORKER, and this is the decision worth defending. A
// container's image is provisioned during `wrangler deploy` - the first one
// takes several minutes. Putting that in `stranded-agent`'s deploy path
// would mean the Worker we can never rename, whose Durable Objects hold
// every team's agents, memory, credentials and transcripts, could no longer
// be deployed while an image was broken or a registry was down. Here, the
// worst an image problem can do is leave agents unable to run code, which
// is a missing feature rather than a stuck product. The agent reaches this
// over a service binding and treats it as fallible.
//
// NO PUBLIC SURFACE. `workers_dev` is false and there are no routes, so the
// only way in is the service binding from a Worker we own. The default
// export answers 404 to anything that somehow arrives anyway, rather than
// leaving a fetch handler that could be grown into an endpoint later.
//
// WHAT THIS WORKER DOES NOT DECIDE. It does not decide WHO may run code -
// that is the builder's grant and the team's daily ceiling, both enforced
// in `stranded-agent` where the identity and the meter already live. This
// Worker's job is narrow: given a scoped sandbox id and a program, run it
// under a hard timeout in a box that falls asleep quickly, and bound what
// comes back.

export { Sandbox };

interface Env {
  Sandbox: DurableObjectNamespace<Sandbox>;
}

export class SandboxRunner extends WorkerEntrypoint<Env> {
  /**
   * Run one program and return what it printed.
   *
   * NEVER THROWS ACROSS THE BINDING. Every failure - a rejected request, a
   * container that would not start, a program that crashed - comes back as
   * a `RunCodeResult` with `ok: false` and a sentence in `error`. The caller
   * is a model's tool result: a thrown RPC error there ends the step and,
   * on a scheduled run, the whole run, for something the model could have
   * simply been told about and worked around.
   */
  async run(input: RunCodeInput): Promise<RunCodeResult> {
    const refusal = rejectReason(input);
    if (refusal) return failure(refusal);

    try {
      // sleepAfter, and never keepAlive - see SLEEP_AFTER's comment for why
      // this one constant is most of what the feature costs.
      const sandbox = getSandbox(this.env.Sandbox, input.sandboxId, {
        sleepAfter: SLEEP_AFTER,
      });

      // `timeout` here is the REMOTE one: it kills the process inside the
      // container. A local wait timeout would only stop us listening and
      // leave the program running - and still billing - which is the
      // opposite of a ceiling.
      const process = await sandbox.exec(buildArgv(input.language, input.code) as [string, ...string[]], {
        timeout: EXEC_TIMEOUT_MS,
      });

      const output = await process.output({
        encoding: "utf8",
        maxBytes: MAX_OUTPUT_BYTES,
        timeout: EXEC_TIMEOUT_MS,
      });

      const note = truncationNote(output);
      return {
        ok: output.exitCode === 0 && !output.timedOut,
        stdout: output.stdout,
        // The note rides on stderr rather than a field of its own so it
        // lands in front of the model without every caller having to
        // remember to render it.
        stderr: note ? `${output.stderr}\n${note}`.trim() : output.stderr,
        exitCode: output.exitCode,
        timedOut: output.timedOut,
        truncated: output.truncated,
      };
    } catch (err) {
      // A container that will not start is an operational problem, not
      // something the model did wrong, and the message says so without
      // leaking an internal stack into a conversation.
      return failure(
        err instanceof Error && err.message
          ? `The sandbox could not run that: ${err.message}`
          : "The sandbox could not run that.",
      );
    }
  }
}

function failure(error: string): RunCodeResult {
  return {
    ok: false,
    stdout: "",
    stderr: "",
    exitCode: -1,
    timedOut: false,
    truncated: false,
    error,
  };
}

export default {
  // There is deliberately nothing here. This Worker is reachable only over
  // the service binding; a fetch handler that did something would be a
  // second, unauthenticated way in.
  fetch(): Response {
    return new Response("not found", { status: 404 });
  },
};
