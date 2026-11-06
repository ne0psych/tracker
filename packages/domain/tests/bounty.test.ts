import { describe, expect, it } from "vitest";
import {
  dedupeKey,
  mapHackerOneState,
  normalizeSeverity,
  normalizeStatus,
} from "../src/index.js";

describe("severity normalization", () => {
  it("passes through canonical values", () => {
    for (const s of ["critical", "high", "medium", "low", "info"] as const) {
      expect(normalizeSeverity(s)).toBe(s);
    }
  });

  it("maps common variants", () => {
    expect(normalizeSeverity("Critical")).toBe("critical");
    expect(normalizeSeverity("moderate")).toBe("medium");
    expect(normalizeSeverity("none")).toBe("info");
  });

  it("defaults unknown to info", () => {
    expect(normalizeSeverity(undefined)).toBe("info");
    expect(normalizeSeverity("weird")).toBe("info");
  });
});

describe("status normalization", () => {
  it("maps HackerOne states 1:1", () => {
    for (const s of [
      "new",
      "triaged",
      "resolved",
      "duplicate",
      "informative",
      "not_applicable",
      "spam",
    ] as const) {
      expect(mapHackerOneState(s)).toBe(s);
    }
  });

  it("maps other platforms' free-text states", () => {
    expect(normalizeStatus("Submitted")).toBe("new");
    expect(normalizeStatus("being-fixed")).toBe("in_progress");
    expect(normalizeStatus("Out of scope")).toBe("not_applicable");
    expect(normalizeStatus("Fixed")).toBe("resolved");
  });
});

describe("dedupe key (§7.7)", () => {
  it("is platform-scoped", () => {
    expect(dedupeKey({ platform: "hackerone", reportRef: "123" })).toBe("hackerone:123");
    expect(dedupeKey({ platform: "ghsa", reportRef: "123" })).not.toBe(
      dedupeKey({ platform: "hackerone", reportRef: "123" }),
    );
  });
});
