// THE PURE HALF OF THE SANDBOX WORKER.
//
// Split from index.ts for the reason every other `-logic` module in this
// repo is: importing `@cloudflare/sandbox` drags in the Container runtime,
// which the plain-node test runner cannot load. The rules worth testing -
// which languages exist, what actually gets executed, what a sandbox id is
// allowed to be - are all here and have no imports at all.

/**
 * What a caller may ask for, and exactly what runs.
 *
 * ARGV, NEVER A SHELL STRING. The `@next` line takes an argv list and there
 * is no implicit shell, which is the property that makes this safe to build
 * from a model's output: the code is an ARGUMENT, never something spliced
 * into a command line. `python3 -c <code>` cannot become
 * `python3 -c x; rm -rf /` however the string is written, because the whole
 * thing after `-c` is one argument. Adding a `/bin/bash -lc` language later
 * would throw that away, so it is not here and should not be added.
 */
export const LANGUAGES = {
  python: { label: "Python", argv: (code: string) => ["python3", "-c", code] as const },
  javascript: { label: "JavaScript", argv: (code: string) => ["node", "-e", code] as const },
} as const;

export type Language = keyof typeof LANGUAGES;

export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && Object.hasOwn(LANGUAGES, value);
}

export function buildArgv(language: Language, code: string): string[] {
  return [...LANGUAGES[language].argv(code)];
}

/**
 * THE TENANT BOUNDARY, and the single most important line in this Worker.
 *
 * A sandbox id picks which container you get. Two customers sharing one id
 * share a filesystem - so one customer's code could read another's files,
 * which is the worst failure this feature could possibly have. The agent
 * passes its own instance key, which already encodes team + agent + end
 * user; this re-checks the SHAPE of what arrived rather than trusting it,
 * because this Worker is the last thing standing between a malformed id and
 * a shared container.
 *
 * A strict charset, not an escape: anything outside it is refused rather
 * than rewritten. Rewriting is how two different ids become the same one.
 */
const ID_SHAPE = /^[a-zA-Z0-9_:.-]{8,200}$/;

export function isValidSandboxId(value: unknown): value is string {
  return typeof value === "string" && ID_SHAPE.test(value);
}

/**
 * Bound what comes back before it reaches a model's context window.
 *
 * A run that prints a megabyte would otherwise blow the turn's token budget
 * on one tool result - the same failure the browser Quick Actions cap for
 * (`maxChars` there, `maxBytes` here). The container enforces the byte cap
 * itself; this says so in words the model can act on, because a silently
 * truncated result reads as a program that stopped early rather than output
 * that was cut.
 */
export const MAX_OUTPUT_BYTES = 40_000;

/** Hard ceiling on one run, enforced INSIDE the container so it actually
 *  kills the process - a local wait timeout would only stop us listening,
 *  leaving the thing running and still billing. */
export const EXEC_TIMEOUT_MS = 30_000;

/**
 * How long a sandbox stays awake after its last command.
 *
 * SIXTY SECONDS, AGAINST A DEFAULT OF TEN MINUTES, and this single constant
 * is most of what the feature costs. Memory and disk bill for every second
 * the box is AWAKE, not for the seconds it works - so a twenty-second job
 * on the default costs about $0.0018 and the same job here costs about
 * $0.00025. Seven times cheaper for a number, and the only thing lost is
 * warm-start speed on a second command more than a minute later.
 *
 * `keepAlive` is deliberately never set. It pins the container awake
 * forever - about $7 a month, each, for as long as nobody notices.
 */
export const SLEEP_AFTER = "60s";

export type RunCodeInput = {
  sandboxId: string;
  language: Language;
  code: string;
};

export type RunCodeResult = {
  ok: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
  truncated: boolean;
  error?: string;
};

/** Validate a request without touching a container. Returns the reason it
 *  is unacceptable, or null when it is fine. */
export function rejectReason(input: Partial<RunCodeInput>): string | null {
  if (!isValidSandboxId(input.sandboxId)) return "bad sandbox id";
  if (!isLanguage(input.language)) {
    return `unknown language — pick one of ${Object.keys(LANGUAGES).join(", ")}`;
  }
  if (typeof input.code !== "string" || input.code.trim() === "") return "no code to run";
  // A ceiling on the SOURCE, separate from the ceiling on the output. A
  // model that has lost the plot can emit an enormous program, and shipping
  // it into a container to fail there costs a container start.
  if (input.code.length > 100_000) return "code is too long";
  return null;
}

/** The sentence a model gets when a run is cut short, appended to whatever
 *  output did arrive so the truncation is never silent. */
export function truncationNote(result: {
  timedOut: boolean;
  truncated: boolean;
}): string | null {
  if (result.timedOut) {
    return `The program was still running after ${EXEC_TIMEOUT_MS / 1000} seconds and was stopped. Any output above is what it had produced by then.`;
  }
  if (result.truncated) {
    return `Output was longer than ${MAX_OUTPUT_BYTES} bytes and has been cut. Print less, or write the full result to a file.`;
  }
  return null;
}
