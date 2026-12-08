// A catalog is the list of datasets the viewer shows. It can be written in code
// or loaded from a JSON file (see examples/catalog.example.json in the
// repository). Always create a catalog with parseCatalog: it checks every field
// and registers the legends the viewer needs.
import type { Indicator, LayerSource } from "./types";
import { registerLegend, type LegendBin } from "./legend";

export interface Catalog {
  title: string;
  credit: string;
  indicators: Indicator[];
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

/** A URL on another site, or a path on this site (but not "//host/path"). */
const ALLOWED_URL_PATTERN = /^(https?:\/\/|\/(?!\/))/;

/** Default image width and overlay opacity of a dataset. */
const DEFAULT_IMAGE_WIDTH = 1440;
const DEFAULT_OPACITY = 0.9;

/**
 * A legend of a few color stops is smoothed into this many bins, so that the
 * values read from the map are not too coarse.
 */
const LEGEND_BIN_COUNT = 256;

/** A color stop of a legend written in a catalog. */
interface LegendStop {
  value: number;
  color: string;
}

type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The text, or an empty string when the value is not text. */
function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** The number, or undefined when the value is not a number. */
function asNumber(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}

function isLegendStop(value: unknown): value is LegendStop {
  return (
    isJsonObject(value) &&
    Number.isFinite(value.value) &&
    HEX_COLOR_PATTERN.test(asText(value.color))
  );
}

/** At least two color stops, so that there is something to blend between. */
function isListOfLegendStops(value: unknown): value is LegendStop[] {
  return Array.isArray(value) && value.length >= 2 && value.every(isLegendStop);
}

/** Stops a catalog error at the field that is wrong, e.g. "indicators[2]: ...". */
function throwCatalogError(where: string, message: string): never {
  throw new Error(`${where}: ${message}`);
}

/** "#rrggbb" as [r, g, b]. */
function hexToRgb(hexColor: string): number[] {
  return [1, 3, 5].map((start) =>
    parseInt(hexColor.slice(start, start + 2), 16)
  );
}

/** Smooths color stops into evenly spaced legend bins. */
export function expandLegendStops(stops: LegendStop[]): LegendBin[] {
  const bins: LegendBin[] = [];

  for (let index = 0; index < LEGEND_BIN_COUNT; index++) {
    // Find the two stops around this bin and blend between them.
    const stopsPosition = (index / (LEGEND_BIN_COUNT - 1)) * (stops.length - 1);
    const lowerIndex = Math.min(Math.floor(stopsPosition), stops.length - 2);
    const blend = stopsPosition - lowerIndex;

    const lowerStop = stops[lowerIndex];
    const upperStop = stops[lowerIndex + 1];
    const lowerColor = hexToRgb(lowerStop.color);
    const upperColor = hexToRgb(upperStop.color);

    const [r, g, b] = lowerColor.map((channel, position) =>
      Math.round(channel + (upperColor[position] - channel) * blend)
    );
    bins.push({
      r,
      g,
      b,
      value: lowerStop.value + (upperStop.value - lowerStop.value) * blend,
    });
  }
  return bins;
}

/**
 * Checks the legend of a layer and registers it under a name. Returns the name.
 * A legend is either written in the catalog ("legend") or named ("colormap").
 */
function readLegendName(raw: JsonObject, where: string): string {
  const legendDefinition = raw.legend;

  if (legendDefinition) {
    const legend: JsonObject = isJsonObject(legendDefinition)
      ? legendDefinition
      : {};
    const stops: unknown = legend.stops;

    if (!isListOfLegendStops(stops)) {
      throwCatalogError(
        where,
        '"legend.stops" needs at least 2 items like {"value": 0, "color": "#0000ff"}'
      );
    }

    const legendName = `inline:${where}`;
    registerLegend(legendName, {
      units: asText(legend.units),
      bins: expandLegendStops(stops),
    });
    return legendName;
  }

  const colormapName = asText(raw.colormap);
  if (!colormapName) {
    throwCatalogError(
      where,
      'needs a "legend" ({stops}) or a "colormap" (GIBS colormap name or URL of its XML)'
    );
  }
  return colormapName;
}

/**
 * Checks one layer of a catalog. The catalog comes from a URL, so this is a
 * trust boundary: every field the viewer relies on is checked here.
 */
function parseLayerSource(raw: JsonObject, where: string): LayerSource {
  const layer = asText(raw.layer);
  const template = asText(raw.template);
  const wms = asText(raw.wms);

  if (!layer && !template) {
    throwCatalogError(
      where,
      'needs "layer" (a WMS layer) or "template" (an image URL containing {date})'
    );
  }
  if (template && !template.includes("{date}")) {
    throwCatalogError(where, '"template" must contain {date}');
  }
  if (raw.format !== undefined && raw.format !== "geotiff") {
    throwCatalogError(where, '"format" can only be "geotiff"');
  }
  if (raw.format === "geotiff" && !template) {
    throwCatalogError(
      where,
      'format "geotiff" needs a "template" (URL of the .tif with {date})'
    );
  }
  for (const url of [wms, template]) {
    if (url && !ALLOWED_URL_PATTERN.test(url)) {
      throwCatalogError(
        where,
        "URLs must start with http://, https:// or / (a path on this site)"
      );
    }
  }

  const start = asText(raw.start);
  const end = asText(raw.end);
  const datesAreValid =
    ISO_DATE_PATTERN.test(start) && ISO_DATE_PATTERN.test(end) && start < end;
  if (!datesAreValid) {
    throwCatalogError(
      where,
      '"start" and "end" must be YYYY-MM-DD dates, start before end'
    );
  }

  return {
    // An image template has no layer name, so the template itself identifies it.
    layer: layer || template,
    colormap: readLegendName(raw, where),
    start,
    end,
    wms: wms || undefined,
    template: template || undefined,
    geotiff: raw.format === "geotiff" || undefined,
    everyDays: asNumber(raw.everyDays),
    unit: asText(raw.unit) || undefined,
    scale: asNumber(raw.scale),
  };
}

/** Checks one dataset of a catalog and fills in what is left out. */
function parseIndicator(
  raw: unknown,
  index: number,
  idsSeen: Set<string>
): Indicator {
  const where = `indicators[${index}]`;

  if (!isJsonObject(raw) || !asText(raw.id) || !asText(raw.name)) {
    throwCatalogError(where, 'needs "id" and "name"');
  }
  const id = asText(raw.id);
  if (idsSeen.has(id)) {
    throwCatalogError(where, `duplicate id "${id}"`);
  }
  idsSeen.add(id);

  const weekly = raw.weekly
    ? parseLayerSource(
        isJsonObject(raw.weekly) ? raw.weekly : {},
        `${where}.weekly`
      )
    : undefined;

  return {
    ...parseLayerSource(raw, where),
    id,
    name: asText(raw.name),
    res: asNumber(raw.res) ?? DEFAULT_IMAGE_WIDTH,
    alpha: asNumber(raw.alpha) ?? DEFAULT_OPACITY,
    north: Boolean(raw.north),
    weekly,
    about: asText(raw.about),
    howto: asText(raw.howto),
    note: asText(raw.note),
  };
}

/**
 * Checks a catalog (the parsed content of a JSON file), fills in defaults and
 * registers its legends. Throws an error that says which field is wrong.
 */
export function parseCatalog(json: unknown): Catalog {
  const rawIndicators: unknown = isJsonObject(json)
    ? json.indicators
    : undefined;

  if (
    !isJsonObject(json) ||
    !asText(json.title) ||
    !Array.isArray(rawIndicators) ||
    rawIndicators.length === 0
  ) {
    throwCatalogError(
      "catalog",
      'needs a "title" and a non-empty "indicators" list'
    );
  }

  const idsSeen = new Set<string>();
  return {
    title: asText(json.title),
    credit: asText(json.credit),
    indicators: rawIndicators.map((rawIndicator: unknown, index: number) =>
      parseIndicator(rawIndicator, index, idsSeen)
    ),
  };
}

/** Downloads a catalog JSON file and checks it. */
export async function loadCatalog(url: string): Promise<Catalog> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`);
  }
  return parseCatalog(await response.json());
}
