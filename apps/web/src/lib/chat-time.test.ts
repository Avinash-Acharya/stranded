import { describe, expect, it } from "vitest";
import { dayLabel, isSameDay } from "./chat-time";

describe("dayLabel", () => {
  const now = new Date(2026, 8, 23, 15, 0).getTime();
  it("names today and yesterday, and a weekday within the week", () => {
    expect(dayLabel(new Date(2026, 8, 23, 1, 0).getTime(), now)).toBe("Today");
    expect(dayLabel(new Date(2026, 8, 22, 23, 59).getTime(), now)).toBe("Yesterday");
    expect(dayLabel(new Date(2026, 8, 20, 12, 0).getTime(), now)).not.toMatch(/Today|Yesterday/);
  });
  it("compares by calendar day, not by 24 hours", () => {
    expect(isSameDay(new Date(2026, 8, 22, 23, 59).getTime(), new Date(2026, 8, 23, 0, 1).getTime())).toBe(false);
  });
});
