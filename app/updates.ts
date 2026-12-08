// Checks for newer data every time the app opens. (A web page cannot run in
// the background, so it cannot check while it is closed.)
import {
  addOneMonth,
  buildFrameUrl,
  type Indicator,
  type LayerSource,
} from "timeline-globe";

const STORAGE_KEY = "cig.updates";

/** Width in pixels of the small image used to check whether a month has data. */
const PROBE_IMAGE_WIDTH = 180;

/** An image with more than this fraction of non-transparent pixels has data. */
const MIN_FRACTION_WITH_DATA = 0.02;

// shortcut: a check stops after a year of catch-up. The next visit continues from there.
const MAX_MONTHS_PER_CHECK = 12;

/** What is kept in the browser between visits. */
export interface StoredUpdates {
  /** The newest month found for each indicator, by indicator id. */
  ends: Record<string, string>;
}

const NO_UPDATES: StoredUpdates = { ends: {} };

export function loadStoredUpdates(): StoredUpdates {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return { ends: stored.ends ?? {} };
  } catch {
    return NO_UPDATES; // missing or corrupt: start without updates
  }
}

export function saveStoredUpdates(updates: StoredUpdates): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updates));
  } catch {
    // Private mode: the updates just will not be remembered.
  }
}

/**
 * Whether an image has data. GIBS answers a date without data with an empty
 * image, so a mostly transparent image means there is no data.
 */
export function imageContainsData(rgbaPixels: ArrayLike<number>): boolean {
  let visiblePixels = 0;
  for (let alphaIndex = 3; alphaIndex < rgbaPixels.length; alphaIndex += 4) {
    if (rgbaPixels[alphaIndex] > 0) {
      visiblePixels++;
    }
  }
  const pixelCount = rgbaPixels.length / 4;
  return visiblePixels / pixelCount > MIN_FRACTION_WITH_DATA;
}

/** Asks for a small image of a date, and checks whether it has data. */
async function dateHasData(
  source: LayerSource,
  date: string
): Promise<boolean> {
  const response = await fetch(buildFrameUrl(source, date, PROBE_IMAGE_WIDTH));
  const blob = await response.blob();
  if (!response.ok || !blob.type.startsWith("image/")) {
    return false;
  }

  const image = await createImageBitmap(blob);
  const context = new OffscreenCanvas(image.width, image.height).getContext(
    "2d"
  )!;
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, image.width, image.height).data;
  return imageContainsData(pixels);
}

/**
 * Looks for months published since the last visit. Returns the new last month
 * of every ongoing indicator that has more data than `knownEndDates` says.
 *
 * `checkDate` can be replaced, which is what the tests do.
 */
export async function findNewerEndDates(
  indicators: Indicator[],
  knownEndDates: Record<string, string>,
  checkDate: (
    source: LayerSource,
    date: string
  ) => Promise<boolean> = dateHasData
): Promise<Record<string, string>> {
  const newerEndDates: Record<string, string> = {};

  const ongoingIndicators = indicators.filter((indicator) => indicator.ongoing);
  await Promise.all(
    ongoingIndicators.map(async (indicator) => {
      const knownEnd = knownEndDates[indicator.id] ?? indicator.end;

      // Walk forward month by month for as long as the next month has data.
      let newestEnd = knownEnd;
      for (let month = 0; month < MAX_MONTHS_PER_CHECK; month++) {
        const nextMonth = addOneMonth(newestEnd);
        const hasData = await checkDate(indicator, nextMonth).catch(
          () => false
        );
        if (!hasData) {
          break;
        }
        newestEnd = nextMonth;
      }

      if (newestEnd !== knownEnd) {
        newerEndDates[indicator.id] = newestEnd;
      }
    })
  );
  return newerEndDates;
}
