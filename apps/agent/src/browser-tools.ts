import type { ToolSet } from "ai";
import { createBrowserTools, createQuickActionTools } from "agents/browser/ai";
import type { BrowserBinding, QuickActionBinding } from "agents/browser";
import {
  QUICK_ACTION_TOOLS,
  withBrowserCeiling,
  withEgressAllowlist,
  type BrowserAccess,
} from "./browser-access";

// THE HALF THAT TOUCHES THE SDK.
//
// Split out of browser-access.ts so that file stays importable from a plain
// node test: `agents/browser/ai` reaches for `cloudflare:` module
// specifiers, which the default ESM loader cannot resolve, so a single file
// holding both would make the ladder and the ceilings untestable. Everything
// with a decision in it lives next door; this is the wiring.

/**
 * The browser tools this agent gets, for its rung, already leashed.
 *
 * SYNCHRONOUS ON PURPOSE. Think's `getTools()` must return synchronously, so
 * nothing in here may await - which is why the ceiling is applied as a
 * wrapper around each tool's `execute` rather than as a check before the set
 * is built. Both SDK factories are themselves synchronous (they build tool
 * definitions; the browser is not touched until a tool is actually called).
 *
 * MISSING BINDING MEANS NO BROWSER, never a throw. A Worker deployed without
 * the Browser Run binding has an agent that cannot browse, which is a true
 * statement the model can work with, rather than a turn that dies the first
 * time it reaches for a page.
 */
export function browserToolsFor(options: {
  access: BrowserAccess;
  /**
   * Both halves, because the SDK keeps them as separate interfaces -
   * `BrowserBinding` is `fetch` (CDP sessions), `QuickActionBinding` is
   * `quickAction` (the stateless ones). The real Browser Run binding has
   * both; the intersection is what says so at the type level.
   */
  browser: (BrowserBinding & QuickActionBinding) | undefined;
  loader: WorkerLoader | undefined;
  ctx: DurableObjectState;
  take: (kind: "read" | "drive") => Promise<boolean>;
  /** Hosts this agent may open. Empty means unrestricted - see egress.ts. */
  allowedHosts: string[];
}): ToolSet {
  const { access, browser, loader, ctx, take, allowedHosts } = options;
  if (access === "off" || !browser) return {};

  // THE ALLOWLIST GOES INSIDE THE CEILING, so a refused host does not spend
  // one of the day's page reads. Being told "not that address" should not
  // cost the same as opening a page.
  const read = withBrowserCeiling(
    withEgressAllowlist(
      createQuickActionTools({ browser, actions: [...QUICK_ACTION_TOOLS] }),
      allowedHosts,
    ),
    "read",
    () => take("read"),
  );

  // The driven rung needs the isolate too. Without LOADER there is nowhere
  // safe to run the model's own TypeScript, and running it here is not an
  // option worth having - so the agent keeps the reading half and loses the
  // driving half, rather than losing both or gaining an unsandboxed one.
  if (access !== "drive" || !loader) return read;

  // `drive` IS NOT ALLOWLISTED, and cannot be - the model writes the
  // navigation, inside TypeScript, and there is no argument to inspect. The
  // listing says so rather than this pretending otherwise. See egress.ts.
  //
  // `quickActions: false` because we already built them above, with their
  // own ceiling. Left at the default they would be created a second time,
  // unleashed, and silently shadow the counted copies.
  const drive = withBrowserCeiling(
    createBrowserTools({ ctx, browser, loader, quickActions: false }),
    "drive",
    () => take("drive"),
  );

  return { ...read, ...drive };
}
