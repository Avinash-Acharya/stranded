import { describe, expect, it } from "vitest";
import {
  UPLOAD_ACCEPT,
  UPLOAD_MAX_EDGE_PX,
  UPLOAD_MAX_ENCODED_BYTES,
  dataUrlBytes,
  formatBytes,
  scaledSize,
} from "./uploads";

// `prepareUpload` itself needs `createImageBitmap` and a canvas, neither of
// which exists under node vitest - what is tested here is the arithmetic and
// the limits, which is where the bugs that matter live. The encode path is
// exercised by actually attaching an image.

describe("scaledSize", () => {
  it("leaves an already-small image alone", () => {
    // Returned unchanged rather than re-encoded at "100%", which would cost
    // a generation loss for nothing.
    expect(scaledSize(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("scales a landscape photo by its long edge", () => {
    expect(scaledSize(4032, 3024)).toEqual({ width: 1568, height: 1176 });
  });

  it("scales a portrait photo by its long edge", () => {
    expect(scaledSize(3024, 4032)).toEqual({ width: 1176, height: 1568 });
  });

  it("preserves the aspect ratio to within a rounded pixel", () => {
    const out = scaledSize(3000, 2000);
    expect(out.width / out.height).toBeCloseTo(1.5, 2);
  });

  it("never returns a zero dimension for an extreme panorama", () => {
    // A 4000x1 image scaled by 1568/4000 is 0.39 pixels tall, which does not
    // encode at all.
    const out = scaledSize(4000, 1);
    expect(out.height).toBeGreaterThanOrEqual(1);
    expect(out.width).toBe(UPLOAD_MAX_EDGE_PX);
  });

  it("treats the cap as inclusive", () => {
    expect(scaledSize(UPLOAD_MAX_EDGE_PX, 900)).toEqual({
      width: UPLOAD_MAX_EDGE_PX,
      height: 900,
    });
  });

  it("honours an explicit max edge", () => {
    expect(scaledSize(1000, 500, 100)).toEqual({ width: 100, height: 50 });
  });
});

describe("dataUrlBytes", () => {
  it("counts the decoded bytes, not the base64 characters", () => {
    // "AAAA" is four base64 characters and three bytes. Getting this
    // backwards would let something a third over the cap through.
    expect(dataUrlBytes("data:image/png;base64,AAAA")).toBe(3);
  });

  it("subtracts one padding character", () => {
    expect(dataUrlBytes("data:image/png;base64,AAA=")).toBe(2);
  });

  it("subtracts two padding characters", () => {
    expect(dataUrlBytes("data:image/png;base64,AA==")).toBe(1);
  });

  it("returns zero for something that is not a data URL", () => {
    expect(dataUrlBytes("https://example.com/a.png")).toBe(0);
  });
});

describe("upload limits", () => {
  it("leaves room under a Durable Object's 1 MiB WebSocket frame", () => {
    // Over the cap the socket does not fail politely - it closes. The
    // headroom is the message text and the JSON envelope around it.
    expect(UPLOAD_MAX_ENCODED_BYTES).toBeLessThan(1024 * 1024);
    expect(1024 * 1024 - UPLOAD_MAX_ENCODED_BYTES).toBeGreaterThan(200 * 1024);
  });

  it("offers images and nothing else, and not GIF", () => {
    // A PDF belongs in the builder's knowledge ingest, chunked and
    // retrievable. GIF is out because a canvas re-encode keeps one frame.
    const types = UPLOAD_ACCEPT.split(",");
    expect(types.every((t) => t.startsWith("image/"))).toBe(true);
    expect(types).not.toContain("image/gif");
  });

  it("matches the agent Worker's own copy of these numbers", () => {
    // A hand-maintained quote: the two apps deliberately share no code, so
    // this is the test that notices when one side moves. The literals are
    // written out rather than imported, which is the whole point.
    expect(UPLOAD_MAX_EDGE_PX).toBe(1568);
    expect(UPLOAD_MAX_ENCODED_BYTES).toBe(700 * 1024);
  });
});

describe("formatBytes", () => {
  it("reads as a size a person would say out loud", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1_572_864)).toBe("1.5 MB");
  });
});
