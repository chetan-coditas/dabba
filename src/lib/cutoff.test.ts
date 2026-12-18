import { describe, it, expect } from "vitest";
import { canModifyOrderForDate, assertBeforeCutoff, CutoffPassedError } from "./cutoff";

// Target date: 2026-12-20 (UTC midnight). Cutoff = 6pm IST on 2026-12-19
// = 2026-12-19T12:30:00Z.
const TARGET_DATE = new Date("2026-12-20T00:00:00Z");

describe("canModifyOrderForDate", () => {
  it("is true well before the cutoff", () => {
    const now = new Date("2026-12-19T10:00:00Z"); // 3:30pm IST, Dec 19
    expect(canModifyOrderForDate(TARGET_DATE, now)).toBe(true);
  });

  it("is true one second before the exact cutoff instant", () => {
    const now = new Date("2026-12-19T12:29:59Z");
    expect(canModifyOrderForDate(TARGET_DATE, now)).toBe(true);
  });

  it("is false at the exact cutoff instant", () => {
    const now = new Date("2026-12-19T12:30:00Z");
    expect(canModifyOrderForDate(TARGET_DATE, now)).toBe(false);
  });

  it("is false after the cutoff", () => {
    const now = new Date("2026-12-19T20:00:00Z"); // 1:30am IST, Dec 20
    expect(canModifyOrderForDate(TARGET_DATE, now)).toBe(false);
  });

  it("is false for today's date (cutoff already necessarily passed)", () => {
    const today = new Date("2026-12-19T00:00:00Z");
    const now = new Date("2026-12-19T01:00:00Z");
    expect(canModifyOrderForDate(today, now)).toBe(false);
  });

  it("is false for a past date", () => {
    const pastDate = new Date("2026-12-01T00:00:00Z");
    const now = new Date("2026-12-19T01:00:00Z");
    expect(canModifyOrderForDate(pastDate, now)).toBe(false);
  });
});

describe("assertBeforeCutoff", () => {
  it("does not throw before the cutoff", () => {
    expect(() =>
      assertBeforeCutoff(TARGET_DATE, new Date("2026-12-19T10:00:00Z")),
    ).not.toThrow();
  });

  it("throws CutoffPassedError after the cutoff", () => {
    expect(() =>
      assertBeforeCutoff(TARGET_DATE, new Date("2026-12-19T20:00:00Z")),
    ).toThrow(CutoffPassedError);
  });
});
