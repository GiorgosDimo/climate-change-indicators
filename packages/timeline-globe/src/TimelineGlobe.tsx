"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import MenuPanel from "./components/MenuPanel";
import TimeDock, { type LegendBarData } from "./components/TimeDock";
import TrendChart from "./components/TrendChart";
import type { LatLon } from "./globe/coordinates";
import GlobeView from "./globe/GlobeView";
import type { FlagSample, HoverReading } from "./globe/types";
import { useCloseOnOutsidePress } from "./hooks/useCloseOnOutsidePress";
import { usePlayback } from "./hooks/usePlayback";
import { useTrendSeries } from "./hooks/useTrendSeries";
import type { Catalog } from "./lib/catalog";
import {
  formatDateForTimeStep,
  getSourceForTimeStep,
  listFrameDates,
  listMonthStarts,
} from "./lib/dates";
import { formatValue } from "./lib/format";
import { buildFrameUrl, supportsDetailImage } from "./lib/frameUrl";
import { loadLegend, type Legend } from "./lib/legend";
import {
  ORIGINAL_PALETTE,
  buildLegendGradientStops,
  type Palette,
} from "./lib/palette";
import type { BoundingBox, TimeStep } from "./lib/types";

/** The hover tooltip is kept this far from the edge of the viewer. */
const TOOLTIP_EDGE_MARGIN = 8;
// shortcut: the tooltip is assumed to be at most 200px wide. Measure it if values get longer.
const TOOLTIP_MAX_WIDTH = 200;
const TOOLTIP_OFFSET_FROM_POINTER = 14;

export interface TimelineGlobeProps {
  catalog: Catalog;
  /** Where CesiumJS is loaded from. The Cesium CDN when left out. Set it to self-host Cesium. */
  cesiumUrl?: string;
  className?: string;
  /** The viewer fills its container, so give it (or its parent) a size. */
  style?: CSSProperties;
}

/**
 * A globe that plays the datasets of a catalog through time, with a menu,
 * a legend, a value reader and a trend graph.
 *
 * This component holds everything the user chooses and works out which frames
 * to show. GlobeView draws them.
 */
export default function TimelineGlobe({
  catalog,
  cesiumUrl,
  className,
  style,
}: TimelineGlobeProps) {
  // ---- What the user has chosen ------------------------------------------

  const [selectedIndicatorId, setSelectedIndicatorId] = useState(
    catalog.indicators[0].id
  );
  const [requestedTimeStep, setRequestedTimeStep] = useState<TimeStep>("month");
  const [palettesByIndicator, setPalettesByIndicator] = useState<
    Record<string, Palette>
  >({});
  const [isMenuOpen, setIsMenuOpen] = useState(true);
  const [readValuesEnabled, setReadValuesEnabled] = useState(true);
  const [flagPosition, setFlagPosition] = useState<LatLon | null>(null);
  const [isChartMinimized, setIsChartMinimized] = useState(false);

  // ---- What the globe reports back ---------------------------------------

  const [hoverReading, setHoverReading] = useState<HoverReading | null>(null);
  const [flagSample, setFlagSample] = useState<FlagSample | null>(null);

  const viewerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // ---- The dataset and its frames ----------------------------------------

  const indicator =
    catalog.indicators.find((option) => option.id === selectedIndicatorId) ??
    catalog.indicators[0];

  // Weekly needs a daily layer. Datasets without one fall back to monthly.
  const timeStep: TimeStep =
    requestedTimeStep === "week" && !indicator.weekly
      ? "month"
      : requestedTimeStep;

  const source = getSourceForTimeStep(indicator, timeStep);
  const palette = palettesByIndicator[indicator.id] ?? ORIGINAL_PALETTE;

  const availableMonths = useMemo(
    () => listMonthStarts(indicator.start, indicator.end),
    [indicator]
  );

  // The part of the months that is selected: [first index, last index].
  const [monthRange, setMonthRange] = useState<[number, number]>([
    0,
    availableMonths.length - 1,
  ]);
  useEffect(() => {
    setMonthRange([0, availableMonths.length - 1]);
  }, [availableMonths]);

  const frameDates = useMemo(
    () =>
      listFrameDates(
        indicator,
        availableMonths.slice(monthRange[0], monthRange[1] + 1),
        timeStep
      ),
    [indicator, availableMonths, monthRange, timeStep]
  );
  const frameUrls = useMemo(
    () => frameDates.map((date) => buildFrameUrl(source, date, indicator.res)),
    [frameDates, source, indicator.res]
  );

  const {
    currentFrameIndex,
    isPlaying,
    framesPerSecond,
    setFramesPerSecond,
    togglePlay,
    seekToFrame,
  } = usePlayback(frameUrls);

  const currentDate: string | undefined = frameDates[currentFrameIndex];
  const frameLabel = currentDate
    ? formatDateForTimeStep(currentDate, timeStep)
    : "";

  // ---- The legend ----------------------------------------------------------

  const [legend, setLegend] = useState<Legend | null>(null);
  useEffect(() => {
    let isStale = false;
    setLegend(null);
    loadLegend(source.colormap)
      .then((loadedLegend) => {
        if (!isStale) {
          setLegend(loadedLegend);
        }
      })
      .catch(() => {}); // without a legend there is no legend bar
    return () => {
      isStale = true;
    };
  }, [source.colormap]);

  const formatValueText = useCallback(
    (value: number, legendUnits: string) =>
      formatValue(source, value, legendUnits),
    [source]
  );
  const formatLegendValue = (value: number) =>
    formatValueText(value, legend?.units ?? "");

  let legendBar: LegendBarData | null = null;
  if (legend && legend.bins.length > 1) {
    const lowestBin = legend.bins[0];
    const highestBin = legend.bins[legend.bins.length - 1];
    legendBar = {
      gradientCss: `linear-gradient(to right, ${buildLegendGradientStops(legend, palette).join(",")})`,
      lowestValueText: formatLegendValue(lowestBin.value),
      highestValueText: formatLegendValue(highestBin.value),
    };
  }

  // ---- The flag and its graph -----------------------------------------------

  // Weekly, monthly and yearly frames of a layer are separate series, because
  // their frames differ. Switching starts a new graph.
  const seriesKey = `${source.layer}|${timeStep}`;
  const flagPoints = useTrendSeries({
    flagSample,
    frameDates,
    frameUrls,
    seriesKey,
    flagPosition,
  });

  /** The URL of the current frame for just the area that is zoomed in on. */
  const buildDetailUrl = useCallback(
    (boundingBox: BoundingBox, width: number, height: number) => {
      if (!currentDate || !supportsDetailImage(source)) {
        return null;
      }
      return buildFrameUrl(source, currentDate, width, boundingBox, height);
    },
    [currentDate, source]
  );

  // ---- Handlers --------------------------------------------------------------

  const closeMenu = useCallback(() => setIsMenuOpen(false), []);
  useCloseOnOutsidePress(isMenuOpen, menuRef, viewerRef, closeMenu);

  const handlePaletteChange = (changes: Partial<Palette>) => {
    setPalettesByIndicator((current) => ({
      ...current,
      [indicator.id]: { ...palette, ...changes },
    }));
  };

  const handleToggleReadValues = (enabled: boolean) => {
    setReadValuesEnabled(enabled);
    if (!enabled) {
      setFlagPosition(null); // no values means no flag
    }
  };

  // ---- The hover tooltip -----------------------------------------------------

  // Next to the pointer, but never outside the viewer.
  const viewerWidth = viewerRef.current?.clientWidth ?? 400;
  const tooltipLeft = hoverReading
    ? Math.max(
        TOOLTIP_EDGE_MARGIN,
        Math.min(
          hoverReading.screenX + TOOLTIP_OFFSET_FROM_POINTER,
          viewerWidth - TOOLTIP_MAX_WIDTH - TOOLTIP_EDGE_MARGIN
        )
      )
    : 0;

  // ---- Render ----------------------------------------------------------------

  const viewerClassName = [
    "tg",
    flagPosition && !isChartMinimized && "tg-with-chart",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div ref={viewerRef} className={viewerClassName} style={style}>
      <GlobeView
        frameUrl={frameUrls[currentFrameIndex] ?? null}
        buildDetailUrl={buildDetailUrl}
        legendName={source.colormap}
        formatValueText={formatValueText}
        opacity={indicator.alpha}
        palette={palette}
        tiltToNorthPole={Boolean(indicator.north)}
        onHoverChange={setHoverReading}
        readValuesEnabled={readValuesEnabled}
        flagPosition={flagPosition}
        onFlagPlaced={setFlagPosition}
        onFlagSample={setFlagSample}
        seriesKey={seriesKey}
        cesiumUrl={cesiumUrl}
      />

      {hoverReading && (
        <div
          className="tg-panel tg-tip"
          style={{
            left: tooltipLeft,
            top: hoverReading.screenY + TOOLTIP_OFFSET_FROM_POINTER,
          }}
        >
          <b>{hoverReading.valueText}</b>
          <span className="tg-cap tg-muted">
            {hoverReading.latitude.toFixed(1)}°,{" "}
            {hoverReading.longitude.toFixed(1)}°
          </span>
        </div>
      )}

      <MenuPanel
        menuRef={menuRef}
        catalog={catalog}
        indicator={indicator}
        onIndicatorChange={setSelectedIndicatorId}
        isOpen={isMenuOpen}
        onToggleOpen={() => setIsMenuOpen((open) => !open)}
        frameLabel={frameLabel}
        palette={palette}
        onPaletteChange={handlePaletteChange}
        availableMonths={availableMonths}
        monthRange={monthRange}
        onMonthRangeChange={setMonthRange}
        timeStep={timeStep}
        onTimeStepChange={setRequestedTimeStep}
      />

      <TimeDock
        legendBar={legendBar}
        frameLabel={frameLabel}
        frameCount={frameDates.length}
        frameIndex={currentFrameIndex}
        isPlaying={isPlaying}
        framesPerSecond={framesPerSecond}
        onSeekFrame={seekToFrame}
        onTogglePlay={togglePlay}
        onChangeFramesPerSecond={setFramesPerSecond}
        readValuesEnabled={readValuesEnabled}
        onToggleReadValues={handleToggleReadValues}
        chart={
          flagPosition && (
            <TrendChart
              title={`${flagPosition[0].toFixed(2)}°, ${flagPosition[1].toFixed(2)}°`}
              points={flagPoints}
              currentDate={currentDate}
              formatValueText={formatLegendValue}
              formatDateLabel={(date) => formatDateForTimeStep(date, timeStep)}
              isMinimized={isChartMinimized}
              onToggleMinimized={() => setIsChartMinimized((value) => !value)}
            />
          )
        }
      />
    </div>
  );
}
