// Re-coloring: GIBS draws each layer with its own fixed colors. Because every
// pixel's color maps back to a legend bin (see decodeColorToValue), a layer can
// be repainted with any palette in the browser.
import { findNearestBinIndex, type Legend } from "./legend";

export type PaletteId = "original" | "viridis" | "blueRed" | "gray" | "custom";

export interface Palette {
  id: PaletteId;
  /** Start and end color of the "custom" palette. Ignored by the others. */
  low: string;
  high: string;
}

export type Rgb = [number, number, number];

/** The layer's own colors, as NASA draws them. */
export const ORIGINAL_PALETTE: Palette = {
  id: "original",
  low: "#2c7bb6",
  high: "#d7191c",
};

/** The palettes offered in the menu. */
export const PALETTE_CHOICES: { id: PaletteId; label: string }[] = [
  { id: "original", label: "Original (NASA)" },
  { id: "viridis", label: "Viridis" },
  { id: "blueRed", label: "Blue to red" },
  { id: "gray", label: "Grayscale" },
  { id: "custom", label: "Custom…" },
];

/** Colors a palette passes through, from low to high. */
const PALETTE_STOPS: Partial<Record<PaletteId, string[]>> = {
  viridis: ["#440154", "#3b528b", "#21908d", "#5dc863", "#fde725"],
  blueRed: ["#313695", "#74add1", "#ffffbf", "#f46d43", "#a50026"],
  gray: ["#000000", "#ffffff"],
};

/** "#rrggbb" as [r, g, b]. */
function hexToRgb(hexColor: string): Rgb {
  const [r, g, b] = [1, 3, 5].map((start) =>
    parseInt(hexColor.slice(start, start + 2), 16)
  );
  return [r, g, b];
}

/** The color at a position (0 = low, 1 = high) along a palette. */
export function colorAtPosition(palette: Palette, position: number): Rgb {
  const hexStops =
    palette.id === "custom"
      ? [palette.low, palette.high]
      : (PALETTE_STOPS[palette.id] ?? [palette.low, palette.high]);
  const stops = hexStops.map(hexToRgb);

  // Find the two stops around the position and blend between them.
  const clampedPosition = Math.min(1, Math.max(0, position));
  const stopsPosition = clampedPosition * (stops.length - 1);
  const lowerIndex = Math.min(stops.length - 2, Math.floor(stopsPosition));
  const blend = stopsPosition - lowerIndex;

  const lower = stops[lowerIndex];
  const upper = stops[lowerIndex + 1];
  return [0, 1, 2].map((channel) =>
    Math.round(lower[channel] + (upper[channel] - lower[channel]) * blend)
  ) as Rgb;
}

/**
 * CSS colors for the legend bar: the layer's own colors, or the colors of the
 * chosen palette.
 */
export function buildLegendGradientStops(
  legend: Legend,
  palette: Palette,
  stopCount = 16
): string[] {
  const cssColors: string[] = [];

  for (let index = 0; index < stopCount; index++) {
    const position = index / (stopCount - 1);

    let color: Rgb;
    if (palette.id === "original" && legend.bins.length > 0) {
      const bin = legend.bins[Math.round(position * (legend.bins.length - 1))];
      color = [bin.r, bin.g, bin.b];
    } else {
      color = colorAtPosition(palette, position);
    }
    cssColors.push(`rgb(${color[0]},${color[1]},${color[2]})`);
  }
  return cssColors;
}

/** A color packed into one number, so it can be a key of a Map. */
const packColor = (r: number, g: number, b: number) => (r << 16) | (g << 8) | b;
/** Marks a color that is not a legend color: it is left as it is. */
const NOT_A_LEGEND_COLOR = -1;

/**
 * Repaints RGBA pixels in place: each legend color becomes its position along
 * the palette.
 */
export function recolorPixelsInPlace(
  pixels: Uint8ClampedArray,
  legend: Legend,
  palette: Palette
): void {
  const binCount = legend.bins.length;
  if (palette.id === "original" || binCount < 2) {
    return;
  }

  // A layer has few distinct colors, so each one is matched only once.
  const newColorByOldColor = new Map<number, number>();

  for (let offset = 0; offset < pixels.length; offset += 4) {
    // (Plain indexing, not subarray: this loop runs once per pixel.)
    const r = pixels[offset];
    const g = pixels[offset + 1];
    const b = pixels[offset + 2];
    const alpha = pixels[offset + 3];
    if (alpha === 0) {
      continue; // transparent pixel: no data here
    }

    const oldColor = packColor(r, g, b);
    let newColor = newColorByOldColor.get(oldColor);

    if (newColor === undefined) {
      const binIndex = findNearestBinIndex(legend, r, g, b);
      if (binIndex < 0) {
        newColor = NOT_A_LEGEND_COLOR;
      } else {
        const paletteColor = colorAtPosition(
          palette,
          binIndex / (binCount - 1)
        );
        newColor = packColor(...paletteColor);
      }
      newColorByOldColor.set(oldColor, newColor);
    }

    if (newColor !== NOT_A_LEGEND_COLOR) {
      pixels[offset] = newColor >> 16;
      pixels[offset + 1] = (newColor >> 8) & 255;
      pixels[offset + 2] = newColor & 255;
    }
  }
}

/** A repainted copy of an image, as a PNG file. */
export async function recolorImage(
  image: ImageBitmap,
  legend: Legend,
  palette: Palette
): Promise<Blob> {
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext("2d", { willReadFrequently: true })!;

  context.drawImage(image, 0, 0);
  const imageData = context.getImageData(0, 0, image.width, image.height);
  recolorPixelsInPlace(imageData.data, legend, palette);
  context.putImageData(imageData, 0, 0);

  return canvas.convertToBlob({ type: "image/png" });
}
