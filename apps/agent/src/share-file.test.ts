import { describe, expect, it } from "vitest";
import { SHARE_FILE_MAX_BYTES, WORKSPACE_MAX_BYTES, shareFileResult, workspaceWriteRefusal } from "./share-file";

const file = { type: "file", name: "march.csv", size: 120, mimeType: "text/csv" };

describe("shareFileResult", () => {
  it("shares a file that is there", () => {
    expect(shareFileResult("/march.csv", file, "Sales")).toEqual({
      shared: true,
      path: "/march.csv",
      name: "march.csv",
      size: 120,
      mimeType: "text/csv",
      note: "Sales",
    });
  });

  it("refuses a missing file, a folder and an oversized file", () => {
    expect(shareFileResult("/nope", null).shared).toBe(false);
    expect(shareFileResult("/dir", { ...file, type: "directory" }).shared).toBe(false);
    expect(shareFileResult("/big", { ...file, size: SHARE_FILE_MAX_BYTES + 1 }).shared).toBe(false);
  });
});

describe("workspaceWriteRefusal", () => {
  it("lets writes through under the limit and ignores tools that add nothing", () => {
    expect(workspaceWriteRefusal("write", { content: "hi" }, 0)).toBeNull();
    expect(workspaceWriteRefusal("read", {}, WORKSPACE_MAX_BYTES * 2)).toBeNull();
  });

  it("refuses a write that would cross the limit, and bash on a full workspace", () => {
    expect(workspaceWriteRefusal("write", { content: "x".repeat(10) }, WORKSPACE_MAX_BYTES - 5)).toMatch(/full/);
    expect(workspaceWriteRefusal("bash", { script: "ls" }, WORKSPACE_MAX_BYTES)).toMatch(/Files page/);
    expect(workspaceWriteRefusal("bash", { script: "ls" }, WORKSPACE_MAX_BYTES - 1)).toBeNull();
  });
});
