import { describe, expect, it } from "vitest";
import {
  describeSchedule,
  describeReminder,
  isDueOn,
  nextAfter,
  nextFire,
} from "../src/index.js";

describe("isDueOn", () => {
  it("daily is always due", () => {
    expect(isDueOn("daily", "2026-11-08")).toBe(true);
  });

  it("weekday schedules match ISO weekdays", () => {
    const s = { weekdays: [1, 3] }; // Mon, Wed
    expect(isDueOn(s, "2026-11-02")).toBe(true); // Mon
    expect(isDueOn(s, "2026-11-04")).toBe(true); // Wed
    expect(isDueOn(s, "2026-11-03")).toBe(false); // Tue
  });

  it("everyN respects the anchor", () => {
    const s = { everyN: 2, anchor: "2026-11-01" };
    expect(isDueOn(s, "2026-11-01")).toBe(true);
    expect(isDueOn(s, "2026-11-03")).toBe(true);
    expect(isDueOn(s, "2026-11-02")).toBe(false);
    expect(isDueOn(s, "2026-10-30")).toBe(false); // before anchor
  });

  it("describe() output matches §7.2 vocabulary", () => {
    expect(describeSchedule("daily")).toBe("Every day");
    expect(describeSchedule({ weekdays: [1, 3] })).toBe("Weekdays · Mon, Wed");
    expect(describeSchedule({ everyN: 2, anchor: "2026-11-01" })).toBe("Every 2 days");
  });
});

describe("nextAfter (task recurrence spawn)", () => {
  it("finds the next occurrence across a month boundary", () => {
    expect(nextAfter("daily", "2026-10-31")).toBe("2026-11-01");
  });

  it("finds the next occurrence across a year boundary", () => {
    expect(nextAfter("daily", "2026-12-31")).toBe("2027-01-01");
  });

  it("everyN cadence holds across boundaries", () => {
    const s = { everyN: 3, anchor: "2026-02-27" }; // 2026 is not a leap year
    expect(nextAfter(s, "2026-02-28")).toBe("2026-03-02");
  });

  it("returns null past the 400-day scan for unsatisfiable schedules", () => {
    expect(nextAfter({ weekdays: [] }, "2026-11-01")).toBeNull();
  });
});

describe("nextFire (reminders)", () => {
  const now = new Date(2026, 10, 5, 10, 0, 0); // local Thu 5 Nov 2026 10:00

  it("daily fires today if still ahead, else tomorrow", () => {
    const s = { kind: "daily" as const, timeMinutes: 21 * 60 + 30 };
    expect(nextFire(s, now)?.getDate()).toBe(5);
    const early = { kind: "daily" as const, timeMinutes: 8 * 60 };
    expect(nextFire(early, now)?.getDate()).toBe(6);
  });

  it("weekdays picks the next selected weekday", () => {
    const s = { kind: "weekdays" as const, days: [7], timeMinutes: 20 * 60 }; // Sunday
    const fired = nextFire(s, now);
    expect(fired?.getDay()).toBe(0);
    expect(fired?.getDate()).toBe(8);
  });

  it("once fires only in the future", () => {
    const future = { kind: "once" as const, atEpochMs: now.getTime() + 60_000 };
    const past = { kind: "once" as const, atEpochMs: now.getTime() - 60_000 };
    expect(nextFire(future, now)).not.toBeNull();
    expect(nextFire(past, now)).toBeNull();
  });

  it("describeReminder renders §S22 mono subtitle format", () => {
    expect(describeReminder({ kind: "daily", timeMinutes: 1290 }, "streak")).toBe(
      "Every day at 21:30 · streak",
    );
  });
});
