// Frame images, fetched once and shared by the globe, playback and the value reader.
import { convertGeoTiffToPng } from "./geotiff";
import { loadLegend } from "./legend";

/** A downloaded frame: the image file and an object URL that shows it. */
export interface LoadedFrame {
  objectUrl: string;
  blob: Blob;
}

/** How many frames are kept. The least recently used one is dropped first. */
const MAX_CACHED_FRAMES = 40;

/**
 * A dropped frame's object URL is only revoked after this long. A revoked URL
 * can no longer be loaded, so a frame that is still being shown must survive.
 */
const REVOKE_DELAY_MS = 30_000;

/** Frames by URL. A Map keeps insertion order, so the first entry is the oldest. */
const framesByUrl = new Map<string, Promise<LoadedFrame>>();

/** Downloads a frame, or returns the one that is already cached. */
export function loadFrame(frameUrl: string): Promise<LoadedFrame> {
  const cachedFrame = framesByUrl.get(frameUrl);
  if (cachedFrame) {
    // Move it to the end: the most recently used frame is dropped last.
    framesByUrl.delete(frameUrl);
    framesByUrl.set(frameUrl, cachedFrame);
    return cachedFrame;
  }

  const request = downloadFrame(frameUrl);
  request.catch(() => framesByUrl.delete(frameUrl)); // allow a retry
  framesByUrl.set(frameUrl, request);
  dropOldestFrameWhenFull();
  return request;
}

/**
 * Downloads one frame. A GeoTIFF is painted with its legend here, so that
 * everything after this sees an ordinary image.
 */
async function downloadFrame(frameUrl: string): Promise<LoadedFrame> {
  // The fragment (see buildFrameUrl) is never sent to the server.
  const [fileUrl, fragment = ""] = frameUrl.split("#");
  const geoTiffOptions = new URLSearchParams(fragment);

  const response = await fetch(fileUrl);

  if (geoTiffOptions.has("tif") && response.ok) {
    const legend = await loadLegend(geoTiffOptions.get("tif")!);
    const width = Number(geoTiffOptions.get("w"));
    const png = await convertGeoTiffToPng(
      await response.arrayBuffer(),
      legend,
      width
    );
    return { objectUrl: URL.createObjectURL(png), blob: png };
  }

  const blob = await response.blob();
  if (!response.ok || !blob.type.startsWith("image/")) {
    throw new Error(`no frame (${response.status})`);
  }
  return { objectUrl: URL.createObjectURL(blob), blob };
}

/** Drops the least recently used frame once there are too many. */
function dropOldestFrameWhenFull(): void {
  if (framesByUrl.size <= MAX_CACHED_FRAMES) {
    return;
  }

  const [oldestUrl] = framesByUrl.keys();
  framesByUrl
    .get(oldestUrl)
    ?.then((frame) =>
      setTimeout(() => URL.revokeObjectURL(frame.objectUrl), REVOKE_DELAY_MS)
    )
    .catch(() => {}); // a frame that failed to load has no URL to revoke
  framesByUrl.delete(oldestUrl);
}
