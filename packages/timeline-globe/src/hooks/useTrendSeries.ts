import { useEffect, useState } from "react";
import type { FlagSample } from "../globe/types";
import type { LatLon } from "../globe/coordinates";
import {
  addSeriesPoint,
  getSeriesPoints,
  type SeriesByFlag,
  type SeriesPoint,
} from "../lib/series";

interface TrendSeriesOptions {
  /** The latest value read at the flag. */
  flagSample: FlagSample | null;
  /** The frames being played, by date and by URL (same order). */
  frameDates: string[];
  frameUrls: string[];
  /**
   * Identifies the series. Weekly, monthly and yearly frames of a layer are
   * separate series, because their frames differ.
   */
  seriesKey: string;
  flagPosition: LatLon | null;
}

/**
 * Collects the values seen at the flagged spot: every frame shown adds one
 * point, so the graph grows while frames play or are scrubbed.
 * Returns the points of the current series, oldest first.
 */
export function useTrendSeries({
  flagSample,
  frameDates,
  frameUrls,
  seriesKey,
  flagPosition,
}: TrendSeriesOptions): SeriesPoint[] {
  const [seriesData, setSeriesData] = useState<{
    seriesKey: string;
    valuesByFlag: SeriesByFlag;
  }>({ seriesKey: "", valuesByFlag: {} });

  // Runs for every new sample. It uses the dates and key of the same render.
  useEffect(() => {
    if (!flagSample || flagSample.value === null) {
      return;
    }
    // The sample belongs to the frame it was read from, which gives its date.
    const date = frameDates[frameUrls.indexOf(flagSample.frameUrl)];
    if (!date) {
      return; // the sample is from a frame of an earlier series
    }

    const value = flagSample.value;
    const flagKey = flagSample.flagPosition.join(",");

    setSeriesData((current) => {
      // Another series than before: start over.
      const earlierValues =
        current.seriesKey === seriesKey ? current.valuesByFlag : {};
      return {
        seriesKey,
        valuesByFlag: addSeriesPoint(earlierValues, flagKey, date, value),
      };
    });
    // Only a new sample adds a point. Changed dates alone must not add one.
  }, [flagSample]);

  if (!flagPosition || seriesData.seriesKey !== seriesKey) {
    return [];
  }
  return getSeriesPoints(seriesData.valuesByFlag, flagPosition.join(","));
}
