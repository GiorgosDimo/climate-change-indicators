import { describe, expect, it } from "vitest";
import {
  addSeriesPoint,
  fitTrendLine,
  getSeriesPoints,
} from "../src/lib/series";

describe("series", () => {
  it("keeps one value per frame date and sorts by date", () => {
    let s = addSeriesPoint({}, "c", "2020-03-01", 3);
    s = addSeriesPoint(s, "c", "2020-01-01", 1);
    s = addSeriesPoint(s, "c", "2020-03-01", 4); // revisiting a frame replaces it
    expect(getSeriesPoints(s, "c")).toEqual([
      { date: "2020-01-01", value: 1 },
      { date: "2020-03-01", value: 4 },
    ]);
  });
  it("keeps cells apart and returns nothing for an unknown cell", () => {
    const s = addSeriesPoint(
      addSeriesPoint({}, "a", "2020-01-01", 1),
      "b",
      "2020-01-01",
      2
    );
    expect(getSeriesPoints(s, "a")).toHaveLength(1);
    expect(getSeriesPoints(s, "z")).toEqual([]);
  });
  it("returns the same object when nothing changed", () => {
    const s = addSeriesPoint({}, "a", "2020-01-01", 1);
    expect(addSeriesPoint(s, "a", "2020-01-01", 1)).toBe(s);
  });

  describe("fitTrendLine", () => {
    const p = (date: string, value: number) => ({ date, value });
    it("fits a rising line", () => {
      const f = fitTrendLine([
        p("2000-01-01", 1),
        p("2001-01-01", 2),
        p("2002-01-01", 3),
      ])!;
      expect(f(Date.parse("2001-01-01"))).toBeCloseTo(2, 1);
      expect(f(Date.parse("2002-01-01"))).toBeGreaterThan(
        f(Date.parse("2000-01-01"))
      );
    });
    it("has no line for fewer than two points or a single date", () => {
      expect(fitTrendLine([p("2000-01-01", 1)])).toBeNull();
      expect(fitTrendLine([p("2000-01-01", 1), p("2000-01-01", 2)])).toBeNull();
    });
  });
});
