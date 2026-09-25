import { it, expect } from "vitest";
import { POPUP_CLOSE_SCRIPT } from "./connect-popup";
it("closes only the named popup on a callback landing", () => {
  const run = (name: string, search: string) => {
    let closed = false;
    new Function("window", "location", POPUP_CLOSE_SCRIPT)({ name, close: () => (closed = true) }, { search });
    return closed;
  };
  expect(run("stranded-connect", "?connected=1")).toBe(true);
  expect(run("stranded-connect", "?x=1&error=denied")).toBe(true);
  expect(run("", "?connected=1")).toBe(false);
  expect(run("stranded-connect", "")).toBe(false);
});
