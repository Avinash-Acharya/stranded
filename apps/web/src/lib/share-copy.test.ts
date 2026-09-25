import { describe, expect, it } from "vitest";
import { shareDescription, shareTitle } from "./share-copy";

const listing = {
  displayName: "Github Monitor",
  operatorName: "General",
  category: "Engineering",
  summary: "Monitors GitHub repositories for changes.",
  purpose: null,
  disclosure: {
    connections: [{ id: "github", label: "GitHub", host: "api.githubcopilot.com", origin: "operator" as const }],
    tools: [],
    schedules: [],
    triggers: [],
    browserAccess: "off" as const,
    egressHosts: [],
    sandbox: false,
  },
};

describe("share copy", () => {
  it("meets X's card lengths for a short listing", () => {
    const title = shareTitle(listing);
    expect(title).toBe("Github Monitor — Engineering agent by General");
    expect(title.length).toBeGreaterThanOrEqual(30);
    expect(title.length).toBeLessThanOrEqual(70);

    const description = shareDescription(listing, "$30/mo");
    expect(description).toContain("Monitors GitHub repositories for changes.");
    expect(description).toContain("Works with GitHub.");
    expect(description).toContain("Plans from $30/mo.");
    expect(description.length).toBeGreaterThanOrEqual(55);
    expect(description.length).toBeLessThanOrEqual(200);
  });

  it("stays under the limits for a long listing, and handles free and 'From' prices", () => {
    const long = { ...listing, displayName: "A".repeat(80), summary: "word ".repeat(80) };
    expect(shareTitle(long).length).toBeLessThanOrEqual(70);
    expect(shareDescription(long, "From $9/mo").length).toBeLessThanOrEqual(200);
    expect(shareDescription(listing, "From $9/mo")).toContain("Plans from $9/mo.");
    expect(shareDescription(listing, "Free")).toContain("Free to use.");
    expect(shareDescription({ ...listing, summary: null, disclosure: null }, null).length).toBeGreaterThanOrEqual(55);
  });
});
