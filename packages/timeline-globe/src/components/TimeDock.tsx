import type { ReactNode } from "react";

/** What the legend bar shows. */
export interface LegendBarData {
  /** CSS background: a gradient of the layer's colors. */
  gradientCss: string;
  /** The values at both ends of the bar. */
  lowestValueText: string;
  highestValueText: string;
}

interface TimeDockProps {
  legendBar: LegendBarData | null;
  /** The date of the current frame, as it is shown. */
  frameLabel: string;
  frameCount: number;
  frameIndex: number;
  isPlaying: boolean;
  framesPerSecond: number;
  onSeekFrame: (frameIndex: number) => void;
  onTogglePlay: () => void;
  onChangeFramesPerSecond: (framesPerSecond: number) => void;
  readValuesEnabled: boolean;
  onToggleReadValues: (enabled: boolean) => void;
  /** A trend graph, shown above the legend. */
  chart?: ReactNode;
}

const MIN_FRAMES_PER_SECOND = 1;
const MAX_FRAMES_PER_SECOND = 10;

/**
 * The bottom panel: trend graph, legend, time slider, play button and speed.
 * The sliders stretch, so the panel fits a phone.
 */
export default function TimeDock({
  legendBar,
  frameLabel,
  frameCount,
  frameIndex,
  isPlaying,
  framesPerSecond,
  onSeekFrame,
  onTogglePlay,
  onChangeFramesPerSecond,
  readValuesEnabled,
  onToggleReadValues,
  chart,
}: TimeDockProps) {
  return (
    <div className="tg-panel tg-dock">
      {chart}

      <div className="tg-legend-row">
        {legendBar && (
          <div data-testid="legend" className="tg-legend">
            <div
              className="tg-legend-bar"
              style={{ background: legendBar.gradientCss }}
            />
            <div className="tg-legend-ends">
              <span className="tg-ellip" data-testid="legend-min">
                {legendBar.lowestValueText}
              </span>
              <span className="tg-ellip" data-testid="legend-max">
                {legendBar.highestValueText}
              </span>
            </div>
          </div>
        )}
        <button
          className="tg-read"
          aria-pressed={readValuesEnabled}
          onClick={() => onToggleReadValues(!readValuesEnabled)}
        >
          <b>Read values</b>
          <span>
            {readValuesEnabled ? "tap globe = flag" : "off: panning only"}
          </span>
        </button>
      </div>

      {frameCount === 0 ? (
        <p className="tg-err">No frames in this period.</p>
      ) : (
        <>
          <div className="tg-line">
            <span className="tg-date" data-testid="frame-date">
              {frameLabel}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(frameCount - 1, 1)}
              value={frameIndex}
              aria-label="Frame"
              onChange={(event) => onSeekFrame(Number(event.target.value))}
            />
          </div>
          <div className="tg-line">
            <button className="tg-btn" onClick={onTogglePlay}>
              {isPlaying ? "Pause" : "Play"}
            </button>
            <input
              type="range"
              min={MIN_FRAMES_PER_SECOND}
              max={MAX_FRAMES_PER_SECOND}
              step={1}
              value={framesPerSecond}
              aria-label="Speed"
              onChange={(event) =>
                onChangeFramesPerSecond(Number(event.target.value))
              }
            />
            <span className="tg-nowrap">{framesPerSecond} fps</span>
          </div>
        </>
      )}
    </div>
  );
}
