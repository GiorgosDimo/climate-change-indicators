import { describe, expect, it } from "vitest";
import { normalizeLongitude, radiansToDegrees } from "../src/globe/coordinates";
import { computeDetailArea } from "../src/globe/detailArea";

/** An area given in degrees, as the radians Cesium reports. */
const inRadians = (
  west: number,
  south: number,
  east: number,
  north: number
) => ({
  west: (west * Math.PI) / 180,
  south: (south * Math.PI) / 180,
  east: (east * Math.PI) / 180,
  north: (north * Math.PI) / 180,
});

describe("computeDetailArea", () => {
  it("adds a little padding around what is on screen", () => {
    const area = computeDetailArea(inRadians(0, 40, 20, 50))!;

    // 5% of the 20 x 10 degree area on every side
    expect(area.boundingBox[0]).toBeCloseTo(-1);
    expect(area.boundingBox[1]).toBeCloseTo(39.5);
    expect(area.boundingBox[2]).toBeCloseTo(21);
    expect(area.boundingBox[3]).toBeCloseTo(50.5);
  });

  it("gives the longest side 1600 pixels and keeps the proportions", () => {
    const area = computeDetailArea(inRadians(0, 40, 20, 50))!;

    expect(area.width).toBe(1600);
    expect(area.height).toBeCloseTo(1600 * (11 / 22), 0);
  });

  it("stays on the globe", () => {
    const area = computeDetailArea(inRadians(-180, -90, 180, 90))!;

    expect(area.boundingBox).toEqual([-180, -90, 180, 90]);
  });

  it("has no area when the camera sees no ground or the view crosses the antimeridian", () => {
    expect(computeDetailArea(undefined)).toBeNull();
    expect(computeDetailArea(inRadians(170, 0, -170, 10))).toBeNull();
  });
});

describe("coordinates", () => {
  it("converts radians to degrees", () => {
    expect(radiansToDegrees(Math.PI)).toBeCloseTo(180);
  });

  it("brings a longitude into -180..180", () => {
    expect(normalizeLongitude(190)).toBeCloseTo(-170);
    expect(normalizeLongitude(-190)).toBeCloseTo(170);
    expect(normalizeLongitude(45)).toBeCloseTo(45);
  });
});
