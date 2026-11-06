import { describe, expect, it } from "vitest";
import {
  DEFAULT_STREAK_SETTINGS,
  addDays,
  computeDayPoints,
  computeStreak,
  diffDays,
  isoWeekday,
  resolveDayStatus,
} from "../src/index.js";

const settings = { ...DEFAULT_STREAK_SETTINGS, goal: 20 as const };

describe("computeDayPoints — §7.1 points matrix", () => {
  it("scores blocks 10 / minimal 7", () => {
    expect(computeDayPoints({ ...empty(), blocksFull: 1 })).toBe(10);
    expect(computeDayPoints({ ...empty(), blocksMinimal: 1 })).toBe(7);
  });

  it("scores habits 5 / minimal 3", () => {
    expect(computeDayPoints({ ...empty(), habitsFull: 2 })).toBe(10);
    expect(computeDayPoints({ ...empty(), habitsMinimal: 2 })).toBe(6);
  });

  it("focus: +1 per 5 min capped at 12", () => {
    expect(computeDayPoints({ ...empty(), focusMinutes: 25 })).toBe(5);
    expect(computeDayPoints({ ...empty(), focusMinutes: 60 })).toBe(12);
    expect(computeDayPoints({ ...empty(), focusMinutes: 120 })).toBe(12); // cap, not 24
  });

  it("tasks: +2 each capped at 10", () => {
    expect(computeDayPoints({ ...empty(), tasksDone: 3 })).toBe(6);
    expect(computeDayPoints({ ...empty(), tasksDone: 10 })).toBe(10); // cap
  });

  it("journal +5, weekly review +15", () => {
    expect(computeDayPoints({ ...empty(), journalSaved: true })).toBe(5);
    expect(computeDayPoints({ ...empty(), reviewCompleted: true })).toBe(15);
  });

  it("combines without caps colliding", () => {
    const a = {
      ...empty(),
      blocksFull: 2,
      habitsFull: 1,
      focusMinutes: 30,
      tasksDone: 5,
      journalSaved: true,
    };
    expect(computeDayPoints(a)).toBe(10 * 2 + 5 + 6 + 10 + 5);
  });
});

describe("day status", () => {
  it("kept when points >= goal", () => {
    expect(resolveDayStatus(20, settings, "2026-11-02")).toBe("kept");
    expect(resolveDayStatus(19, settings, "2026-11-02")).toBe("missed");
  });

  it("rest on user rest weekdays (max 2 enforced by caller/UI)", () => {
    const s = { ...settings, restWeekdays: [7] }; // Sunday
    expect(resolveDayStatus(0, s, "2026-11-08")).toBe("rest"); // 2026-11-08 is a Sunday
    expect(resolveDayStatus(0, s, "2026-11-09")).toBe("missed");
  });
});

describe("streak engine", () => {
  it("counts consecutive kept days ending today", () => {
    const days = range("2026-11-01", 5).map((date) => ({ date, points: 25 }));
    const r = computeStreak(days, settings, "2026-11-05");
    expect(r.current).toBe(5);
    expect(r.best).toBe(5);
  });

  it("falls back to yesterday when today is provisional (not yet kept)", () => {
    const days = range("2026-11-01", 4).map((date) => ({ date, points: 25 }));
    const r = computeStreak(days, settings, "2026-11-05"); // today missing
    expect(r.current).toBe(4);
  });

  it("a missed day breaks the streak", () => {
    const days = [
      { date: "2026-11-01", points: 25 },
      { date: "2026-11-02", points: 0 },
      { date: "2026-11-03", points: 25 },
    ];
    const r = computeStreak(days, settings, "2026-11-03");
    expect(r.current).toBe(1);
  });

  it("rest days neither break nor extend the run", () => {
    const s = { ...settings, restWeekdays: [7] };
    const days = [
      { date: "2026-11-06", points: 25 }, // Fri
      { date: "2026-11-07", points: 25 }, // Sat
      { date: "2026-11-08", points: 0 }, // Sun — rest
      { date: "2026-11-09", points: 25 }, // Mon
    ];
    const r = computeStreak(days, s, "2026-11-09");
    expect(r.current).toBe(3);
  });

  it("awards a freeze per 7 kept days, stock capped at 2", () => {
    const days = range("2026-10-01", 10).map((date) => ({ date, points: 25 }));
    const r = computeStreak(days, settings, "2026-10-10");
    expect(r.freezesEarned).toBe(1);
    expect(r.freezesInStock).toBe(1);
  });

  it("auto-uses a freeze on a missed day when enabled", () => {
    const days = [
      ...range("2026-10-01", 7).map((date) => ({ date, points: 25 })), // earns freeze
      { date: "2026-10-08", points: 0 }, // missed → frozen
      { date: "2026-10-09", points: 25 },
    ];
    const r = computeStreak(days, settings, "2026-10-09");
    expect(r.days.find((d) => d.date === "2026-10-08")?.status).toBe("frozen");
    expect(r.current).toBe(9);
    expect(r.freezesInStock).toBe(0);
  });

  it("never auto-freezes today (today is provisional)", () => {
    const days = [
      ...range("2026-10-01", 7).map((date) => ({ date, points: 25 })),
      { date: "2026-10-08", points: 0 }, // today, missed
    ];
    const r = computeStreak(days, settings, "2026-10-08");
    expect(r.days.find((d) => d.date === "2026-10-08")?.status).toBe("missed");
    expect(r.current).toBe(7);
  });

  it("does not auto-freeze when disabled", () => {
    const off = { ...settings, autoFreeze: false };
    const days = [
      ...range("2026-10-01", 7).map((date) => ({ date, points: 25 })),
      { date: "2026-10-08", points: 0 },
    ];
    const r = computeStreak(days, off, "2026-10-09");
    expect(r.days.find((d) => d.date === "2026-10-08")?.status).toBe("missed");
    // Yesterday (10-08) is missed and unfrozen, so the streak has ended.
    expect(r.current).toBe(0);
  });

  it("tracks best streak across breaks (autoFreeze off)", () => {
    const off = { ...settings, autoFreeze: false };
    const days = [
      ...range("2026-10-01", 10).map((date) => ({ date, points: 25 })),
      { date: "2026-10-11", points: 0 },
      ...range("2026-10-12", 3).map((date) => ({ date, points: 25 })),
    ];
    const r = computeStreak(days, off, "2026-10-14");
    expect(r.best).toBe(10);
    expect(r.current).toBe(3);
  });
});

describe("date helpers", () => {
  it("addDays crosses month and year boundaries", () => {
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29"); // leap year
  });

  it("diffDays is sign-aware", () => {
    expect(diffDays("2026-11-01", "2026-11-10")).toBe(9);
    expect(diffDays("2026-11-10", "2026-11-01")).toBe(-9);
  });

  it("isoWeekday: 2026-11-02 is a Monday (ISO 1)", () => {
    expect(isoWeekday("2026-11-02")).toBe(1);
    expect(isoWeekday("2026-11-08")).toBe(7);
  });
});

function empty() {
  return {
    blocksFull: 0,
    blocksMinimal: 0,
    habitsFull: 0,
    habitsMinimal: 0,
    focusMinutes: 0,
    tasksDone: 0,
    journalSaved: false,
    reviewCompleted: false,
  };
}

function range(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}
