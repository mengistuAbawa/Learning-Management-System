import { describe, expect, it } from "vitest";
import {
  formatDashboardCount,
  formatDashboardPercent,
  parseDashboardNumber,
} from "./adminDashboardMetrics";

describe("admin dashboard metric formatting", () => {
  it("formats finite values and safely handles empty or malformed values", () => {
    expect(formatDashboardCount(0)).toBe("0");
    expect(formatDashboardCount("1250")).toBe("1,250");
    expect(formatDashboardCount(null)).toBe("—");
    expect(formatDashboardCount("not-a-number")).toBe("—");
    expect(parseDashboardNumber(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("formats only finite percentages in the valid range", () => {
    expect(formatDashboardPercent(42.35)).toBe("42.4%");
    expect(formatDashboardPercent(0)).toBe("0.0%");
    expect(formatDashboardPercent(null)).toBe("—");
    expect(formatDashboardPercent(undefined)).toBe("—");
    expect(formatDashboardPercent("")).toBe("—");
    expect(formatDashboardPercent("invalid")).toBe("—");
    expect(formatDashboardPercent(Number.NaN)).toBe("—");
    expect(formatDashboardPercent(Number.POSITIVE_INFINITY)).toBe("—");
    expect(formatDashboardPercent(101)).toBe("—");
  });
});
