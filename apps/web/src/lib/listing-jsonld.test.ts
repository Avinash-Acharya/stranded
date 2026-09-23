import { describe, expect, it } from "vitest";
import { serializeJsonLd } from "@/components/directory/listing-jsonld";

describe("serializeJsonLd", () => {
  it("never lets a builder's text close the script tag", () => {
    const out = serializeJsonLd({ description: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("<");
    expect(JSON.parse(out).description).toBe("</script><script>alert(1)</script>");
  });
});
