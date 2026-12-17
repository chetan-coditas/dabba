import { describe, it, expect } from "vitest";
import { startOfWeekUTC } from "./dates";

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
