// Date helpers and the schedule of frames of a dataset.
//
// NASA GIBS does not snap dates: a date with no data returns a blank image.
// Frames are therefore requested on each layer's real cadence (everyDays), and
// gaps in the record simply play as blank frames.
import type { Indicator, LayerSource, TimeStep } from "./types";

const MILLISECONDS_PER_DAY = 86_400_000;
const DEFAULT_WEEKLY_STEP_DAYS = 7;
const MONTHS_PER_YEAR = 12;

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Milliseconds at midnight UTC of a YYYY-MM-DD date. */
function parseUtcDate(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`);
}

/** The YYYY-MM-DD date of a point in time. */
function toIsoDate(milliseconds: number): string {
  return new Date(milliseconds).toISOString().slice(0, 10);
}

/** The last day of the month that `isoDate` falls in. */
function getLastDayOfMonth(isoDate: string): string {
  const [year, month] = isoDate.split("-").map(Number);
  // Day 0 of the next month is the last day of this month.
  return toIsoDate(Date.UTC(year, month, 0));
}

/** The first day of the month after `isoDate`. */
export function addOneMonth(isoDate: string): string {
  const [year, month] = isoDate.split("-").map(Number);
  if (month === MONTHS_PER_YEAR) {
    return `${year + 1}-01-01`;
  }
  return `${year}-${String(month + 1).padStart(2, "0")}-01`;
}

/** Every 1st of the month between two dates, both months included. */
export function listMonthStarts(firstDate: string, lastDate: string): string[] {
  const lastMonth = lastDate.slice(0, 7);
  const monthStarts: string[] = [];

  let monthStart = `${firstDate.slice(0, 7)}-01`;
  while (monthStart.slice(0, 7) <= lastMonth) {
    monthStarts.push(monthStart);
    monthStart = addOneMonth(monthStart);
  }
  return monthStarts;
}

/**
 * The layer that supplies the frames of a time step. Weekly frames come from
 * the dataset's daily layer, when it has one.
 */
export function getSourceForTimeStep(
  indicator: Indicator,
  timeStep: TimeStep
): LayerSource {
  if (timeStep === "week" && indicator.weekly) {
    return indicator.weekly;
  }
  return indicator;
}

/**
 * The first date on the layer's own cadence that is on or after `isoDate`.
 * Layers without a special cadence are returned unchanged.
 */
function snapToCadence(source: LayerSource, isoDate: string): string {
  if (!source.everyDays) {
    return isoDate;
  }

  const stepMilliseconds = source.everyDays * MILLISECONDS_PER_DAY;
  const anchor = parseUtcDate(source.start);
  const stepsSinceAnchor = Math.ceil(
    (parseUtcDate(isoDate) - anchor) / stepMilliseconds
  );
  return toIsoDate(anchor + Math.max(0, stepsSinceAnchor) * stepMilliseconds);
}

/** Dates of the weekly frames: one every few days, through the chosen months. */
function listWeeklyFrameDates(
  source: LayerSource,
  firstMonth: string,
  lastMonth: string
): string[] {
  const stepMilliseconds =
    (source.everyDays ?? DEFAULT_WEEKLY_STEP_DAYS) * MILLISECONDS_PER_DAY;

  // Stay inside both the chosen months and the layer's own record.
  const firstTime = Math.max(
    parseUtcDate(firstMonth),
    parseUtcDate(source.start)
  );
  const lastTime = Math.min(
    parseUtcDate(getLastDayOfMonth(lastMonth)),
    parseUtcDate(source.end)
  );

  const startTime = source.everyDays
    ? parseUtcDate(snapToCadence(source, toIsoDate(firstTime)))
    : firstTime;

  const frameDates: string[] = [];
  for (let time = startTime; time <= lastTime; time += stepMilliseconds) {
    frameDates.push(toIsoDate(time));
  }
  return frameDates;
}

/**
 * Dates of the frames to show for the chosen months.
 * - week: a frame every few days
 * - month: one frame per month
 * - year: one frame per year (the same calendar month every year)
 */
export function listFrameDates(
  indicator: Indicator,
  months: string[],
  timeStep: TimeStep
): string[] {
  if (months.length === 0) {
    return [];
  }

  const source = getSourceForTimeStep(indicator, timeStep);

  if (timeStep === "week") {
    return listWeeklyFrameDates(source, months[0], months[months.length - 1]);
  }

  const monthsToShow =
    timeStep === "year"
      ? months.filter((_, index) => index % MONTHS_PER_YEAR === 0)
      : months;

  return monthsToShow
    .map((month) => snapToCadence(source, month))
    .filter((date) => date <= source.end);
}

/** A date as dd/mm/yyyy. */
export function formatDayMonthYear(isoDate: string): string {
  return isoDate.split("-").reverse().join("/");
}

/** A date as the label of a frame: dd/mm/yyyy (week), "Mar 2020" (month) or "2020" (year). */
export function formatDateForTimeStep(
  isoDate: string,
  timeStep: TimeStep
): string {
  const year = isoDate.slice(0, 4);

  if (timeStep === "week") {
    return formatDayMonthYear(isoDate);
  }
  if (timeStep === "year") {
    return year;
  }
  const monthName = MONTH_NAMES[Number(isoDate.slice(5, 7)) - 1];
  return `${monthName} ${year}`;
}
