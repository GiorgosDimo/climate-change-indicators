import type { LatLon } from "./coordinates";

/** Where the pointer is on the screen and on the globe. */
export interface PointerPosition {
  screenX: number;
  screenY: number;
  latitude: number;
  longitude: number;
}

/** What is under the pointer: shown as the hover tooltip. */
export interface HoverReading extends PointerPosition {
  valueText: string;
}

/** The value of the flagged pixel in one frame. */
export interface FlagSample {
  /** Null where the frame has no data. */
  value: number | null;
  /** The frame this value was read from. */
  frameUrl: string;
  flagPosition: LatLon;
}
