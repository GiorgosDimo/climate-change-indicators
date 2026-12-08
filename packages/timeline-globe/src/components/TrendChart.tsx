import {
  MIN_POINTS_FOR_GRAPH,
  fitTrendLine,
  type SeriesPoint,
} from "../lib/series";

interface TrendChartProps {
  /** The coordinates of the flagged spot. */
  title: string;
  points: SeriesPoint[];
  /** The date of the frame on screen, marked in the graph. */
  currentDate?: string;
  formatValueText: (value: number) => string;
  formatDateLabel: (isoDate: string) => string;
  isMinimized: boolean;
  onToggleMinimized: () => void;
}

// The size of the drawing. It is stretched to the width of the panel.
const CHART_WIDTH = 300;
const CHART_HEIGHT = 64;
const CHART_VERTICAL_PADDING = 4;

/**
 * A small line graph of the values at the flagged spot over time, with a dashed
 * trend line. It can be minimized to its title bar.
 */
export default function TrendChart({
  title,
  points,
  currentDate,
  formatValueText,
  formatDateLabel,
  isMinimized,
  onToggleMinimized,
}: TrendChartProps) {
  const toggleButton = (
    <button
      aria-label={isMinimized ? "Show graph" : "Minimize graph"}
      title={isMinimized ? "Show graph" : "Minimize graph"}
      onClick={onToggleMinimized}
    >
      {isMinimized ? "▴" : "▾"}
    </button>
  );

  // Only the title bar.
  if (isMinimized) {
    const frameWord = points.length === 1 ? "frame" : "frames";
    return (
      <div className="tg-chart" data-testid="trend-min">
        <div className="tg-chart-head">
          <span>
            Flag at {title}{" "}
            <span className="tg-muted">
              · {points.length} {frameWord}
            </span>
          </span>
          {toggleButton}
        </div>
      </div>
    );
  }

  // Too few points for a graph: tell the user how to get more.
  if (points.length < MIN_POINTS_FOR_GRAPH) {
    return (
      <div className="tg-chart" data-testid="trend-hint">
        <div className="tg-chart-head">
          <span>Flag at {title}</span>
          {toggleButton}
        </div>
        <p className="tg-cap tg-muted">
          {points.length} of {MIN_POINTS_FOR_GRAPH} frames collected. Press Play
          or drag the time slider to build the graph.
        </p>
      </div>
    );
  }

  // Work out where everything goes in the drawing.
  const times = points.map((point) => Date.parse(point.date));
  const firstTime = times[0];
  const lastTime = times[times.length - 1];

  const trendLine = fitTrendLine(points);
  const trendStartValue = trendLine?.(firstTime) ?? points[0].value;
  const trendEndValue = trendLine?.(lastTime) ?? points[0].value;

  // The vertical range includes the trend line, so it is never cut off.
  const values = points.map((point) => point.value);
  const lowestValue = Math.min(...values, trendStartValue, trendEndValue);
  const highestValue = Math.max(...values, trendStartValue, trendEndValue);

  const toX = (time: number) =>
    lastTime === firstTime
      ? 0
      : ((time - firstTime) / (lastTime - firstTime)) * CHART_WIDTH;

  const toY = (value: number) => {
    if (highestValue === lowestValue) {
      return CHART_HEIGHT / 2;
    }
    const fractionFromBottom =
      (value - lowestValue) / (highestValue - lowestValue);
    const drawingHeight = CHART_HEIGHT - 2 * CHART_VERTICAL_PADDING;
    return (
      CHART_HEIGHT - CHART_VERTICAL_PADDING - fractionFromBottom * drawingHeight
    );
  };

  const currentX = currentDate ? toX(Date.parse(currentDate)) : null;
  const isCurrentDateInView =
    currentX !== null && currentX >= 0 && currentX <= CHART_WIDTH;

  const dataLinePoints = points
    .map((point, index) => `${toX(times[index])},${toY(point.value)}`)
    .join(" ");

  return (
    <div className="tg-chart" data-testid="trend">
      <div className="tg-chart-head">
        <span>
          {title} <span className="tg-muted">· dashed = trend</span>
        </span>
        {toggleButton}
      </div>

      <svg
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden
      >
        {/* The frame on screen. */}
        {isCurrentDateInView && (
          <line
            x1={currentX}
            x2={currentX}
            y1={0}
            y2={CHART_HEIGHT}
            stroke="#fff"
            strokeOpacity={0.5}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {/* The trend line. */}
        {trendLine && (
          <line
            x1={0}
            y1={toY(trendStartValue)}
            x2={CHART_WIDTH}
            y2={toY(trendEndValue)}
            stroke="#ffb74d"
            strokeWidth={2}
            strokeDasharray="6 4"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {/* The values. */}
        <polyline
          fill="none"
          stroke="#90caf9"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
          points={dataLinePoints}
        />
      </svg>

      <div className="tg-chart-foot tg-muted">
        <span>{formatDateLabel(points[0].date)}</span>
        <span data-testid="trend-range">
          {formatValueText(lowestValue)} – {formatValueText(highestValue)}
        </span>
        <span>{formatDateLabel(points[points.length - 1].date)}</span>
      </div>
    </div>
  );
}
