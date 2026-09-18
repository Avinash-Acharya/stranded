import { tool, type ToolSet } from "ai";
import { z } from "zod";

// THE `run_code` TOOL.
//
// Thin on purpose: every decision that matters lives somewhere else. The
// gate is sandbox-access.ts, the ceiling is TeamDO's `recordSandboxRun`,
// and everything about how the program actually runs - argv rather than a
// shell, the 30-second kill, the 40KB output cap, the 60-second sleep - is
// in the sandbox Worker, where it can be tested without a Durable Object
// and changed without redeploying the agent.
//
// WHAT THE DESCRIPTION HAS TO SAY, and it is not decoration. A model that
// does not know the filesystem is temporary will write a file and then
// plan around reading it back next week. A model that does not know there
// is no network will spend a run on `pip install`. Both are failures that
// look like the sandbox being broken, and both are one sentence to avoid.

export interface SandboxRunner {
  run(input: {
    sandboxId: string;
    language: "python" | "javascript";
    code: string;
  }): Promise<{
    ok: boolean;
    stdout: string;
    stderr: string;
    exitCode: number;
    timedOut: boolean;
    truncated: boolean;
    error?: string;
  }>;
}

export function runCodeTool(options: {
  /** The scoped instance key - team, agent and end user. This is the tenant
   *  boundary: it picks which container the code runs in, so two customers
   *  must never be able to produce the same one. */
  sandboxId: string;
  runner: SandboxRunner;
  /** One call's worth of the team's daily budget. Returns false when it is
   *  spent. */
  take: () => Promise<boolean>;
  /** What to say when it is spent. */
  limitMessage: string;
}): ToolSet {
  return {
    run_code: tool({
      description: [
        "Run a short Python or JavaScript program in a fresh, isolated Linux sandbox and get back whatever it printed.",
        "Use it for work that is easier to compute than to reason about: arithmetic over a lot of numbers, parsing or reshaping data, checking a calculation, generating a file.",
        "Python has pandas, numpy and matplotlib available.",
        "The sandbox has NO network access and NO access to any of your connected accounts - it only sees what you put in the program itself.",
        "Its filesystem does not survive: treat every run as starting from an empty directory, and print anything you need to keep.",
        "Programs are stopped after 30 seconds, and output longer than about 40KB is cut.",
      ].join(" "),
      inputSchema: z.object({
        language: z
          .enum(["python", "javascript"])
          .describe("Which runtime to use. Prefer python for data work."),
        code: z
          .string()
          .min(1)
          .describe(
            "The complete program. Print what you want to see - a value that is merely computed and not printed is lost.",
          ),
      }),
      execute: async ({ language, code }) => {
        // Taken BEFORE the run, for the same reason the browser ceilings
        // are: a container is paid for by starting one, so a ceiling that
        // only counted completed runs is one that a program timing out
        // walks straight past - and that is the most expensive run there
        // is.
        const allowed = await options.take();
        if (!allowed) {
          return { error: "sandbox_limit_reached", message: options.limitMessage };
        }

        const result = await options.runner.run({
          sandboxId: options.sandboxId,
          language,
          code,
        });

        if (result.error) {
          // An operational failure, handed over as a readable sentence
          // rather than thrown - a throw would end the step and, on a
          // scheduled run, the run.
          return { error: "sandbox_unavailable", message: result.error };
        }

        // Returned as a plain object rather than a formatted string so the
        // model can tell an empty stdout from a crash: `exitCode` is the
        // difference between "it ran and printed nothing" and "it did not
        // run", and those need different next moves.
        return {
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
          timedOut: result.timedOut,
          truncated: result.truncated,
        };
      },
    }),
  };
}
