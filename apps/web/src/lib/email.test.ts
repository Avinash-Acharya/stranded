import { describe, expect, it } from "vitest";
import { renderEmail } from "./email";

describe("renderEmail", () => {
  const mail = renderEmail("https://stranded.page", {
    heading: "Out of <credit>",
    lines: ["Top up \"now\" & continue.", "  "],
    action: { label: "Open Stranded", url: "https://stranded.page/org/billing?a=1&b=2" },
    reason: "You got this because it needs your attention.",
  });

  it("escapes every piece of text and the link", () => {
    expect(mail.html).toContain("Out of &lt;credit&gt;");
    expect(mail.html).toContain("Top up &quot;now&quot; &amp; continue.");
    expect(mail.html).toContain('href="https://stranded.page/org/billing?a=1&amp;b=2"');
    expect(mail.html).not.toContain("<credit>");
  });

  it("loads the PNG logo from the deployment's own origin", () => {
    expect(mail.html).toContain('src="https://stranded.page/email-logo.png"');
  });

  it("says why it was sent, in both parts, and skips blank lines", () => {
    expect(mail.text).toContain("You got this because it needs your attention.");
    expect(mail.text).toContain("Open Stranded: https://stranded.page/org/billing?a=1&b=2");
    expect(mail.text).not.toMatch(/\n\n\s+\n\n/);
  });
});
