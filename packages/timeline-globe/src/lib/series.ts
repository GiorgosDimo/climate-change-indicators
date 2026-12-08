// The values seen at a flagged spot over time, and the trend line through them.

/** One value at one date. */
export interface SeriesPoint {
  date: string;
  value: number;
}

/** Values per flagged spot: spot key -> frame date -> value. */
export type SeriesByFlag = Record<string, Record<string, number>>;

/** A graph with fewer points is not useful. */
export const MIN_POINTS_FOR_GRAPH = 5;

/**
 * Stores a value for a frame date. The date is the key, so scrubbing back or
 * looping replaces a point instead of adding a duplicate.
 */
export function addSeriesPoint(
  series: SeriesByFlag,
  flagKey: string,
  date: string,
  value: number
): SeriesByFlag {
  if (series[flagKey]?.[date] === value) {
    return series; // nothing changed, so React need not render again
  }
  return { ...series, [flagKey]: { ...series[flagKey], [date]: value } };
}

/** The points of a flagged spot, oldest first. */
export function getSeriesPoints(
  series: SeriesByFlag,
  flagKey: string
): SeriesPoint[] {
  const valuesByDate = series[flagKey] ?? {};

  return Object.entries(valuesByDate)
    .sort(([firstDate], [secondDate]) => (firstDate < secondDate ? -1 : 1))
    .map(([date, value]) => ({ date, value }));
}

/**
 * The least-squares line through the points, as a function from a point in
 * time (milliseconds) to a value. Null when there is no line to draw: fewer
 * than two points, or all points on the same date.
 */
export function fitTrendLine(
  points: SeriesPoint[]
): ((milliseconds: number) => number) | null {
  if (points.length < 2) {
    return null;
  }

  const times = points.map((point) => Date.parse(point.date));
  const averageTime = average(times);
  const averageValue = average(points.map((point) => point.value));

  let timeVariance = 0;
  let covariance = 0;
  points.forEach((point, index) => {
    const timeOffset = times[index] - averageTime;
    timeVariance += timeOffset ** 2;
    covariance += timeOffset * (point.value - averageValue);
  });

  if (timeVariance === 0) {
    return null;
  }

  const slope = covariance / timeVariance;
  return (milliseconds) => averageValue + slope * (milliseconds - averageTime);
}

function average(numbers: number[]): number {
  return numbers.reduce((sum, number) => sum + number, 0) / numbers.length;
}
