import { describe, expect, it } from "vitest";
import {
  EXEC_TIMEOUT_MS,
  LANGUAGES,
  MAX_OUTPUT_BYTES,
  SLEEP_AFTER,
  buildArgv,
  isLanguage,
  isValidSandboxId,
  rejectReason,
  truncationNote,
} from "./run-code";

describe("buildArgv", () => {
  it("passes the program as ONE argument, never as shell text", () => {
    // THE PROPERTY THAT MAKES THIS SAFE TO BUILD FROM A MODEL'S OUTPUT.
    // There is no implicit shell on this SDK line: the code is an argv
    // element, so nothing inside it can end the command and start another
    // one. If this ever starts producing a `/bin/bash -lc` form, that
    // guarantee is gone and this test should fail loudly.
    const argv = buildArgv("python", "print(1); rm -rf /");
    expect(argv).toEqual(["python3", "-c", "print(1); rm -rf /"]);
    expect(argv).toHaveLength(3);
  });

  it("keeps a quote-heavy program intact rather than escaping it", () => {
    const code = `print("he said \\"hi\\"; $(whoami) \`id\`")`;
    expect(buildArgv("javascript", code)[2]).toBe(code);
  });

  it("knows exactly two languages, and no shell among them", () => {
    expect(Object.keys(LANGUAGES).sort()).toEqual(["javascript", "python"]);
    for (const language of Object.keys(LANGUAGES)) {
      const [executable] = buildArgv(language as keyof typeof LANGUAGES, "x");
      expect(["python3", "node"]).toContain(executable);
      expect(executable).not.toMatch(/sh$|bash$/);
    }
  });
});

describe("isLanguage", () => {
  it("refuses anything not on the list, including prototype keys", () => {
    expect(isLanguage("python")).toBe(true);
    expect(isLanguage("bash")).toBe(false);
    expect(isLanguage("toString")).toBe(false);
    expect(isLanguage("constructor")).toBe(false);
    expect(isLanguage(undefined)).toBe(false);
  });
});

describe("isValidSandboxId", () => {
  it("accepts the scoped instance keys the agent actually sends", () => {
    expect(isValidSandboxId("team_abc:agent_default:eu_12345")).toBe(true);
    expect(isValidSandboxId("team-abc.agent.eu_1234")).toBe(true);
  });

  it("refuses anything that could collapse two customers into one box", () => {
    // THE WORST FAILURE THIS FEATURE COULD HAVE. The id picks the
    // container, so two customers sharing an id share a filesystem. Short,
    // empty, or punctuation-bearing ids are refused rather than cleaned
    // up: rewriting an id is exactly how two different ones become the
    // same one.
    expect(isValidSandboxId("")).toBe(false);
    expect(isValidSandboxId("short")).toBe(false);
    expect(isValidSandboxId("team abc:agent")).toBe(false);
    expect(isValidSandboxId("team/../other:agent_x")).toBe(false);
    expect(isValidSandboxId("team\nabc:agent_x")).toBe(false);
    expect(isValidSandboxId("x".repeat(201))).toBe(false);
    expect(isValidSandboxId(null)).toBe(false);
    expect(isValidSandboxId(12345678)).toBe(false);
  });
});

describe("rejectReason", () => {
  const good = { sandboxId: "team_abc:agent_default:eu_1", language: "python" as const, code: "print(1)" };

  it("passes a well-formed request", () => {
    expect(rejectReason(good)).toBeNull();
  });

  it("checks the sandbox id before anything else", () => {
    // Order matters: the id is the tenant boundary, so a request with a bad
    // id must be refused for THAT reason rather than for whichever other
    // problem happened to be noticed first.
    expect(rejectReason({ ...good, sandboxId: "no", language: "klingon" as never })).toBe(
      "bad sandbox id",
    );
  });

  it("refuses an unknown language and says what it knows", () => {
    const reason = rejectReason({ ...good, language: "bash" as never });
    expect(reason).toContain("unknown language");
    expect(reason).toContain("python");
  });

  it("refuses an empty program rather than starting a container for it", () => {
    expect(rejectReason({ ...good, code: "" })).toBe("no code to run");
    expect(rejectReason({ ...good, code: "   \n  " })).toBe("no code to run");
  });

  it("refuses an enormous program", () => {
    expect(rejectReason({ ...good, code: "x".repeat(100_001) })).toBe("code is too long");
  });
});

describe("truncationNote", () => {
  it("says a run was killed, so the model does not read it as finished", () => {
    // Output that stops is indistinguishable from a program that ended,
    // and a model told nothing will happily summarise half a result as
    // the whole one.
    const note = truncationNote({ timedOut: true, truncated: false });
    expect(note).toContain("stopped");
    expect(note).toContain(String(EXEC_TIMEOUT_MS / 1000));
  });

  it("says output was cut, and suggests the fix", () => {
    const note = truncationNote({ timedOut: false, truncated: true });
    expect(note).toContain(String(MAX_OUTPUT_BYTES));
    expect(note).toContain("file");
  });

  it("prefers the timeout when both happened, because it is the bigger fact", () => {
    expect(truncationNote({ timedOut: true, truncated: true })).toContain("stopped");
  });

  it("is silent on a clean run", () => {
    expect(truncationNote({ timedOut: false, truncated: false })).toBeNull();
  });
});

describe("the leash", () => {
  it("sleeps far sooner than the ten-minute default", () => {
    // This one constant is most of what the feature costs: memory and disk
    // bill for every second the box is AWAKE, not for the seconds it
    // works. A test rather than a comment because a later "make it feel
    // faster" change would be a sevenfold cost increase with no other
    // visible effect.
    expect(SLEEP_AFTER).toBe("60s");
  });

  it("caps a single run well under a turn's patience", () => {
    expect(EXEC_TIMEOUT_MS).toBeLessThanOrEqual(30_000);
  });
});
