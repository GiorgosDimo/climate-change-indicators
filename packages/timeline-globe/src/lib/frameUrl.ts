import type { BoundingBox, LayerSource } from "./types";

export const GIBS_WMS_URL =
  "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi";

const WHOLE_GLOBE: BoundingBox = [-180, -90, 180, 90];

/** What is needed to build the URL of a frame. */
type FrameSource = Pick<
  LayerSource,
  "layer" | "wms" | "template" | "geotiff"
> & {
  colormap?: string;
};

/**
 * Whether a sharper image of just the zoomed-in area can be requested.
 * A fixed image template always shows the whole globe, so it cannot.
 */
export function supportsDetailImage(source: FrameSource): boolean {
  if (source.geotiff) {
    return false;
  }
  return !source.template || source.template.includes("{bbox}");
}

/** The URL of a frame from an image template, with its placeholders filled in. */
function fillTemplate(
  source: FrameSource & { template: string },
  date: string,
  width: number,
  height: number,
  boundingBox: BoundingBox
): string {
  const url = source.template
    .replace(/\{date\}/g, date)
    .replace(/\{width\}/g, String(width))
    .replace(/\{height\}/g, String(height))
    .replace(/\{bbox\}/g, boundingBox.join(","));

  if (!source.geotiff) {
    return url;
  }
  // The fragment is never sent to the server. It tells loadFrame to paint the
  // file with this legend, at this width.
  return `${url}#tif=${encodeURIComponent(source.colormap ?? "")}&w=${width}`;
}

/** A WMS GetMap request (EPSG:4326, one date) for one frame. */
function buildWmsUrl(
  source: FrameSource,
  date: string,
  width: number,
  height: number,
  boundingBox: BoundingBox
): string {
  const endpoint = source.wms ?? GIBS_WMS_URL;
  const separator = endpoint.includes("?") ? "&" : "?";

  return (
    `${endpoint}${separator}SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1` +
    `&SRS=EPSG:4326&BBOX=${boundingBox.join(",")}` +
    `&WIDTH=${width}&HEIGHT=${height}` +
    `&FORMAT=image/png&TRANSPARENT=TRUE&STYLES=` +
    `&LAYERS=${source.layer}&TIME=${date}`
  );
}

/**
 * The image URL of one frame, either a WMS request or the image template with
 * its placeholders filled in. Without a height, the box's aspect ratio is kept.
 */
export function buildFrameUrl(
  source: FrameSource,
  date: string,
  width: number,
  boundingBox: BoundingBox = WHOLE_GLOBE,
  height?: number
): string {
  const [west, south, east, north] = boundingBox;
  const imageHeight =
    height ?? Math.round((width * (north - south)) / (east - west));

  if (source.template) {
    return fillTemplate(
      { ...source, template: source.template },
      date,
      width,
      imageHeight,
      boundingBox
    );
  }
  return buildWmsUrl(source, date, width, imageHeight, boundingBox);
}
