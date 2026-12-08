import type { LatLon } from "./coordinates";
import { decodeColorToValue, type Legend } from "../lib/legend";

/** Pixels more transparent than this have no data. */
const MIN_OPAQUE_ALPHA = 128;

/** What one pixel of a frame says. */
export interface PixelReading {
  /** The value in the legend's units. Null where the frame has no data. */
  value: number | null;
  units: string;
  /** The center of the pixel, so the flag can mark exactly what was read. */
  pixelCenter: LatLon;
}

/**
 * Reads the pixel of a whole-globe image at a latitude/longitude and turns its
 * color back into a value, using the layer's legend.
 */
export function readPixel(
  image: ImageBitmap,
  legend: Legend,
  latitude: number,
  longitude: number
): PixelReading {
  // The image covers longitude -180..180 and latitude 90..-90.
  const column = Math.min(
    image.width - 1,
    Math.floor(((longitude + 180) / 360) * image.width)
  );
  const row = Math.min(
    image.height - 1,
    Math.floor(((90 - latitude) / 180) * image.height)
  );

  // Draw just that pixel onto a 1x1 canvas, to read its color.
  const context = new OffscreenCanvas(1, 1).getContext("2d")!;
  context.drawImage(image, column, row, 1, 1, 0, 0, 1, 1);
  const [r, g, b, alpha] = context.getImageData(0, 0, 1, 1).data;

  return {
    value:
      alpha < MIN_OPAQUE_ALPHA ? null : decodeColorToValue(legend, r, g, b),
    units: legend.units,
    pixelCenter: [
      90 - ((row + 0.5) / image.height) * 180,
      -180 + ((column + 0.5) / image.width) * 360,
    ],
  };
}
