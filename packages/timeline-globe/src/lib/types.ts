/** How far apart the frames of a time series are. */
export type TimeStep = "week" | "month" | "year";

/** An area of the globe in degrees: [west, south, east, north]. */
export type BoundingBox = [
  west: number,
  south: number,
  east: number,
  north: number,
];

/**
 * One source of frames: a WMS layer, or a series of image or GeoTIFF files,
 * together with the legend that explains its colors.
 */
export interface LayerSource {
  /** WMS layer name (for an image template: just a unique name). */
  layer: string;
  /** WMS endpoint. NASA GIBS is used when this is left out. */
  wms?: string;
  /** Instead of WMS: image URL with {date} (and optionally {width} {height} {bbox}). */
  template?: string;
  /** The template's files are GeoTIFFs, painted with the legend in the browser. */
  geotiff?: boolean;
  /**
   * Legend used to turn a pixel color back into a value. Either a GIBS
   * colormap name, the URL of its XML, or the name of a registered inline legend.
   */
  colormap: string;
  /** First date with data (YYYY-MM-DD). */
  start: string;
  /** Last date with data (YYYY-MM-DD). */
  end: string;
  /** Native spacing in days when it is not daily or monthly (anchored at `start`). */
  everyDays?: number;
  /** Unit shown when the legend has none (or, with `scale`, instead of it). */
  unit?: string;
  /** Multiplier applied to legend values for display, e.g. mm/hr to mm/day. */
  scale?: number;
}

/** One dataset in the menu, with the text that explains it. */
export interface Indicator extends LayerSource {
  id: string;
  name: string;
  /** Image width in pixels (the height is half of it). Higher where the data is finer. */
  res: number;
  /** Overlay opacity. Lower for atmospheric layers so the map shows through. */
  alpha: number;
  /** Tilt the globe towards the north pole when this dataset is selected. */
  north?: boolean;
  /** Still being produced, so the new-data check applies. */
  ongoing?: boolean;
  /** A daily layer sampled every 7 days, used for the weekly time step. */
  weekly?: LayerSource;
  /** What the dataset is. */
  about: string;
  /** How to interpret the colors. */
  howto: string;
  /** Caveats, such as missing months. */
  note: string;
}
