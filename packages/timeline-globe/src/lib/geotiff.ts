// GeoTIFF frames. The file is read in the browser, resampled onto a whole-globe
// grid and painted with the layer's legend. That turns it into the same kind of
// colored image as every other source.
import type { Legend, LegendBin } from "./legend";

/** Tolerance, in degrees, when checking that a file stays inside the globe. */
const EXTENT_TOLERANCE = 1e-6;

/** GeoTIFF key value of a geographic (latitude/longitude) model. */
const GEOGRAPHIC_MODEL_TYPE = 2;

/** A whole-globe grid of values. NaN = no data, or outside the file. */
export interface GlobeGrid {
  values: Float32Array;
  width: number;
  height: number;
}

/**
 * Reads the first band of a latitude/longitude GeoTIFF and resamples it onto a
 * grid of `width` x `width / 2` cells that covers the whole globe.
 */
export async function readGeoTiff(
  fileContent: ArrayBuffer,
  width: number
): Promise<GlobeGrid> {
  // Loaded only when a GeoTIFF is first used.
  const { fromArrayBuffer } = await import("geotiff");
  const tiff = await fromArrayBuffer(fileContent);
  const image = await tiff.getImage();

  const geoKeys = image.getGeoKeys();
  const isProjected = geoKeys?.ProjectedCSTypeGeoKey;
  const isNotGeographic =
    geoKeys?.GTModelTypeGeoKey &&
    geoKeys.GTModelTypeGeoKey !== GEOGRAPHIC_MODEL_TYPE;
  if (!geoKeys || isProjected || isNotGeographic) {
    throw new Error(
      "GeoTIFF must use latitude/longitude (EPSG:4326); reproject it with gdalwarp -t_srs EPSG:4326"
    );
  }

  const [west, south, east, north] = image.getBoundingBox();
  const staysInsideGlobe =
    west >= -180 - EXTENT_TOLERANCE &&
    east <= 180 + EXTENT_TOLERANCE &&
    south >= -90 - EXTENT_TOLERANCE &&
    north <= 90 + EXTENT_TOLERANCE;
  if (!staysInsideGlobe) {
    throw new Error(
      "GeoTIFF longitudes must be within -180..180 and latitudes within -90..90"
    );
  }

  const height = Math.round(width / 2);

  // Where the file's area lands on the globe grid, in grid cells.
  const firstColumn = Math.round(((west + 180) / 360) * width);
  const lastColumn = Math.round(((east + 180) / 360) * width);
  const firstRow = Math.round(((90 - north) / 180) * height);
  const lastRow = Math.round(((90 - south) / 180) * height);
  const columnCount = Math.max(1, lastColumn - firstColumn);
  const rowCount = Math.max(1, lastRow - firstRow);

  // shortcut: the whole file is decoded before it is resampled, so very large
  // rasters (tens of thousands of pixels wide) are slow. Upgrade by reading
  // overviews or tiles.
  const [firstBand] = await image.readRasters({
    samples: [0],
    width: columnCount,
    height: rowCount,
    resampleMethod: "nearest",
    interleave: false,
  });
  const noDataValue = image.getGDALNoData();

  // Copy the file's cells into the globe grid. Everything else stays empty.
  const values = new Float32Array(width * height).fill(NaN);
  for (let row = 0; row < rowCount && firstRow + row < height; row++) {
    for (let column = 0; column < columnCount; column++) {
      if (firstColumn + column >= width) {
        break;
      }
      const value = firstBand[row * columnCount + column];
      if (value !== noDataValue && Number.isFinite(value)) {
        values[(firstRow + row) * width + firstColumn + column] = value;
      }
    }
  }
  return { values, width, height };
}

/**
 * RGBA pixels for a grid of values: each value gets the color of the nearest
 * legend bin. Values outside the legend take its end colors, and cells without
 * data stay transparent.
 */
export function paintGridWithLegend(
  values: ArrayLike<number>,
  bins: LegendBin[]
): Uint8ClampedArray<ArrayBuffer> {
  const binsByValue = [...bins].sort(
    (first, second) => first.value - second.value
  );
  const pixels = new Uint8ClampedArray(values.length * 4);

  for (let cell = 0; cell < values.length; cell++) {
    const value = values[cell];
    if (Number.isNaN(value)) {
      continue; // stays transparent
    }

    // Binary search: the first bin whose value is not below this value.
    let low = 0;
    let high = binsByValue.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (binsByValue[middle].value < value) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }

    // The nearest bin is that one or the one before it.
    const previous = binsByValue[low - 1];
    const isPreviousNearer =
      low > 0 && value - previous.value < binsByValue[low].value - value;
    const nearest = isPreviousNearer ? previous : binsByValue[low];

    pixels.set([nearest.r, nearest.g, nearest.b, 255], cell * 4);
  }
  return pixels;
}

/** Reads a GeoTIFF and paints it with a legend, as a PNG of the whole globe. */
export async function convertGeoTiffToPng(
  fileContent: ArrayBuffer,
  legend: Legend,
  width: number
): Promise<Blob> {
  const { values, height } = await readGeoTiff(fileContent, width);

  const canvas = new OffscreenCanvas(width, height);
  const pixels = paintGridWithLegend(values, legend.bins);
  canvas
    .getContext("2d")!
    .putImageData(new ImageData(pixels, width, height), 0, 0);

  return canvas.convertToBlob({ type: "image/png" });
}
