import { describe, it, expect } from "vitest";
import { startOfWeekUTC, addDaysUTC } from "./dates";

describe("addDaysUTC", () => {
  it("adds days, truncating to UTC midnight", () => {
    const date = new Date("2027-01-04T15:30:00.000Z");
    expect(addDaysUTC(date, 1).toISOString()).toBe("2027-01-05T00:00:00.000Z");
  });

  it("rolls over a month boundary", () => {
    const date = new Date("2027-01-31T00:00:00.000Z");
    expect(addDaysUTC(date, 1).toISOString()).toBe("2027-02-01T00:00:00.000Z");
  });

  it("supports negative offsets", () => {
    const date = new Date("2027-01-05T00:00:00.000Z");
    expect(addDaysUTC(date, -1).toISOString()).toBe("2027-01-04T00:00:00.000Z");
  });
});

describe("startOfWeekUTC", () => {
  it("returns the same date when given a Monday", () => {
    const monday = new Date("2027-01-04T15:30:00.000Z");
    expect(startOfWeekUTC(monday).toISOString()).toBe("2027-01-04T00:00:00.000Z");
  });

  it("rolls a Sunday back to the preceding Monday", () => {
    const sunday = new Date("2027-01-10T08:00:00.000Z");
    expect(startOfWeekUTC(sunday).toISOString()).toBe("2027-01-04T00:00:00.000Z");
  });

  it("rolls a Wednesday back to that week's Monday", () => {
    const wednesday = new Date("2027-01-06T23:59:00.000Z");
    expect(startOfWeekUTC(wednesday).toISOString()).toBe("2027-01-04T00:00:00.000Z");
  });
});
