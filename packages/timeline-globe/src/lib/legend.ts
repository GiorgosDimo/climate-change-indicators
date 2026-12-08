// Legends: the list of colors a layer is drawn with, and the value each color stands for.
//
// The images only contain colors, so to read a value back from a pixel the app
// looks up the legend color that is closest to the pixel's color.

/** One color of a legend and the value it stands for. */
export interface LegendBin {
  r: number;
  g: number;
  b: number;
  value: number;
}

export interface Legend {
  units: string;
  bins: LegendBin[];
}

/** NASA GIBS serves the legend of each layer as a colormap XML file. */
const GIBS_COLORMAP_URL = "https://gibs.earthdata.nasa.gov/colormaps/v1.3";

/**
 * A pixel counts as a legend color when its squared RGB distance to it is
 * below this (about 30 per channel). Resampled and border pixels fall outside.
 */
const MAX_SQUARED_COLOR_DISTANCE = 900;

/** Legends that were loaded or registered, by name or URL. */
const legendsByName = new Map<string, Promise<Legend>>();

/** Converts the text of a GIBS colormap XML file into a legend. */
export function parseGibsColormap(xml: string): Legend {
  const document = new DOMParser().parseFromString(xml, "text/xml");

  // The data legend is the ColorMap with the most entries.
  // The other one only describes "No Data".
  const colorMaps = [...document.querySelectorAll("ColorMap")];
  colorMaps.sort(
    (first, second) =>
      second.querySelectorAll("ColorMapEntry").length -
      first.querySelectorAll("ColorMapEntry").length
  );
  const dataColorMap = colorMaps[0];

  const bins: LegendBin[] = [];
  if (!dataColorMap) {
    return { units: "", bins };
  }

  for (const entry of dataColorMap.querySelectorAll("ColorMapEntry")) {
    // `value` is already in display units (e.g. ppbv, NDVI).
    // `sourceValue` is the raw encoding of the layer.
    const valueText =
      entry.getAttribute("value") ?? entry.getAttribute("sourceValue");
    if (!valueText || entry.getAttribute("transparent") === "true") {
      continue;
    }

    // A value is a range such as "[10.00,20.00)". Use the middle of the range.
    const rangeEnds = valueText
      .replace(/[[\]()]/g, "")
      .split(",")
      .map(Number)
      .filter(Number.isFinite);
    if (rangeEnds.length === 0) {
      continue;
    }
    const middleValue =
      rangeEnds.reduce((sum, end) => sum + end, 0) / rangeEnds.length;

    const [r, g, b] = entry.getAttribute("rgb")!.split(",").map(Number);
    bins.push({ r, g, b, value: middleValue });
  }

  return { units: dataColorMap.getAttribute("units") ?? "", bins };
}

/** Makes a legend available under a name (used for legends written in a catalog). */
export function registerLegend(name: string, legend: Legend): void {
  legendsByName.set(name, Promise.resolve(legend));
}

/**
 * Loads a legend. `name` is a registered legend, a GIBS colormap name, or the
 * URL of a colormap XML file in the GIBS format.
 */
export function loadLegend(name: string): Promise<Legend> {
  const known = legendsByName.get(name);
  if (known) {
    return known;
  }

  const url = /^https?:\/\//.test(name)
    ? name
    : `${GIBS_COLORMAP_URL}/${name}.xml`;

  const request = fetch(url)
    .then((response) => {
      if (!response.ok) {
        throw new Error(`colormap ${name}: ${response.status}`);
      }
      return response.text();
    })
    .then(parseGibsColormap);

  request.catch(() => legendsByName.delete(name)); // allow a retry
  legendsByName.set(name, request);
  return request;
}

/**
 * Index of the legend color closest to a pixel color.
 * -1 when no legend color is close enough.
 */
export function findNearestBinIndex(
  legend: Legend,
  r: number,
  g: number,
  b: number
): number {
  let nearestIndex = -1;
  let nearestDistance = MAX_SQUARED_COLOR_DISTANCE;

  legend.bins.forEach((bin, index) => {
    const distance = (bin.r - r) ** 2 + (bin.g - g) ** 2 + (bin.b - b) ** 2;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = index;
    }
  });
  return nearestIndex;
}

/** The value of the legend color closest to a pixel color, or null. */
export function decodeColorToValue(
  legend: Legend,
  r: number,
  g: number,
  b: number
): number | null {
  const binIndex = findNearestBinIndex(legend, r, g, b);
  return binIndex < 0 ? null : legend.bins[binIndex].value;
}
