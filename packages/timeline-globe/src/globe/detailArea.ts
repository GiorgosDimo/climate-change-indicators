import { radiansToDegrees } from "./coordinates";
import type { BoundingBox } from "../lib/types";

/** The longest side of a detail image, in pixels. */
const DETAIL_IMAGE_MAX_SIDE = 1600;

/** The detail image covers a little more than the screen, so panning does not show its edge. */
const DETAIL_PADDING_FRACTION = 0.05;

/** An area in radians, as Cesium reports what the camera sees. */
interface AreaInRadians {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** The area and size of a sharper image to request for what is on screen. */
export interface DetailArea {
  boundingBox: BoundingBox;
  width: number;
  height: number;
}

/**
 * Works out which area, and how many pixels, the detail image should have.
 * Null when the visible area cannot be described as one box (the camera sees
 * no ground, or the view crosses the antimeridian).
 */
export function computeDetailArea(
  visibleArea: AreaInRadians | undefined
): DetailArea | null {
  if (!visibleArea || visibleArea.east < visibleArea.west) {
    return null;
  }

  const west = radiansToDegrees(visibleArea.west);
  const south = radiansToDegrees(visibleArea.south);
  const east = radiansToDegrees(visibleArea.east);
  const north = radiansToDegrees(visibleArea.north);

  const paddingLongitude = (east - west) * DETAIL_PADDING_FRACTION;
  const paddingLatitude = (north - south) * DETAIL_PADDING_FRACTION;

  // Add the padding, but stay on the globe.
  const boundingBox: BoundingBox = [
    Math.max(-180, west - paddingLongitude),
    Math.max(-90, south - paddingLatitude),
    Math.min(180, east + paddingLongitude),
    Math.min(90, north + paddingLatitude),
  ];

  // Give the longest side the maximum number of pixels, and keep the proportions.
  const longitudeSpan = boundingBox[2] - boundingBox[0];
  const latitudeSpan = boundingBox[3] - boundingBox[1];
  const pixelsPerDegree =
    DETAIL_IMAGE_MAX_SIDE / Math.max(longitudeSpan, latitudeSpan);

  return {
    boundingBox,
    width: Math.round(longitudeSpan * pixelsPerDegree),
    height: Math.round(latitudeSpan * pixelsPerDegree),
  };
}
