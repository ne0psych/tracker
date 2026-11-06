import { describe, expect, it } from "vitest";
import { humanWeekRange, isoWeekKey, isoWeekMonday, isoWeekWindow } from "../src/index.js";

describe("ISO weeks (§7.6)", () => {
  it("2026-11-02 (Mon) is 2026-W45", () => {
    expect(isoWeekKey("2026-11-02")).toBe("2026-W45");
    expect(isoWeekKey("2026-11-08")).toBe("2026-W45"); // Sunday same week
    expect(isoWeekKey("2026-11-09")).toBe("2026-W46"); // next Monday
  });

  it("year boundary weeks belong to the Thursday's year", () => {
    expect(isoWeekKey("2027-01-01")).toBe("2026-W53"); // Fri, week 53 of 2026
    expect(isoWeekKey("2026-12-28")).toBe("2026-W53"); // Mon
  });

  it("isoWeekMonday returns the Monday", () => {
    expect(isoWeekMonday("2026-11-08")).toBe("2026-11-02"); // Sun → Mon
    expect(isoWeekMonday("2026-11-05")).toBe("2026-11-02"); // Thu → Mon
  });

  it("window is Mon–Sun", () => {
    expect(isoWeekWindow("2026-11-05")).toEqual({ start: "2026-11-02", end: "2026-11-08" });
  });

  it("humanWeekRange matches the S14 mono sub-line format", () => {
    expect(humanWeekRange("2026-W45")).toBe("Mon 2 Nov – Sun 8 Nov");
  });
});
