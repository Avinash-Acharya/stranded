import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { buildToolSet, TOOL_CALL_TIMEOUT_MS, type BucketATool } from "./registry";
import type { TeamDO } from "../team";

// KB §14c item 11: server.ts's stopWhen predicates can only run between AI
// SDK steps, so a hung tool call would otherwise block a step forever and
// never let the wall-clock ceiling fire. buildToolSet's per-call timeout is
// the harness-level backstop for that - these tests pin the two behaviors
// that make it work: a hanging run() eventually rejects (not hangs forever),
// and a normal run() is unaffected.

function fakeTeam(credential: string | null): DurableObjectStub<TeamDO> {
  return { getCredential: vi.fn().mockResolvedValue(credential) } as unknown as DurableObjectStub<TeamDO>;
}

const fakeOptions = { toolCallId: "call_1", messages: [] } as any;

describe("buildToolSet", () => {
  it("resolves normally for a tool that completes quickly", async () => {
    const tool: BucketATool<{ x: number }> = {
      name: "quick_tool",
      description: "d",
      credentialProvider: "sentry",
      inputSchema: z.object({ x: z.number() }),
      run: vi.fn().mockResolvedValue({ ok: true }),
    };
    const toolSet = buildToolSet(fakeTeam("cred"), [tool]);
    const result = await toolSet.quick_tool.execute!({ x: 1 }, fakeOptions);
    expect(result).toEqual({ ok: true });
  });

  it("rejects with the original error when a required credential is missing", async () => {
    const tool: BucketATool<{}> = {
      name: "no_cred_tool",
      description: "d",
      credentialProvider: "sentry",
      inputSchema: z.object({}),
      run: vi.fn(),
    };
    const toolSet = buildToolSet(fakeTeam(null), [tool]);
    await expect(toolSet.no_cred_tool.execute!({}, fakeOptions)).rejects.toThrow(
      "No sentry credential connected for this team.",
    );
    expect(tool.run).not.toHaveBeenCalled();
  });

  it("times out a run() that never resolves, instead of hanging the step forever", async () => {
    vi.useFakeTimers();
    try {
      const tool: BucketATool<{}> = {
        name: "hanging_tool",
        description: "d",
        credentialProvider: "sentry",
        inputSchema: z.object({}),
        run: () => new Promise(() => {}), // never resolves - simulates a leaked socket/hung fetch
      };
      const toolSet = buildToolSet(fakeTeam("cred"), [tool]);
      const promise = toolSet.hanging_tool.execute!({}, fakeOptions);
      const assertion = expect(promise).rejects.toThrow(/hanging_tool.*timed out/);
      await vi.advanceTimersByTimeAsync(TOOL_CALL_TIMEOUT_MS);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not fire the timeout for a run() that resolves well within the ceiling", async () => {
    vi.useFakeTimers();
    try {
      const tool: BucketATool<{}> = {
        name: "slow_but_fine_tool",
        description: "d",
        credentialProvider: "sentry",
        inputSchema: z.object({}),
        run: () => new Promise((resolve) => setTimeout(() => resolve("done"), 1_000)),
      };
      const toolSet = buildToolSet(fakeTeam("cred"), [tool]);
      const promise = toolSet.slow_but_fine_tool.execute!({}, fakeOptions);
      await vi.advanceTimersByTimeAsync(1_000);
      await expect(promise).resolves.toBe("done");
    } finally {
      vi.useRealTimers();
    }
  });
});
