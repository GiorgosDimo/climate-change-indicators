interface RangeSliderProps {
  min: number;
  max: number;
  /** The selected range: [start, end]. */
  value: [number, number];
  onChange: (range: [number, number]) => void;
  /** Accessible names of the start and end thumb. */
  thumbLabels: [string, string];
}

/** Width of a slider thumb, in pixels. */
const THUMB_SIZE = 14;

/** Two-thumb slider, built from two native range inputs on top of each other. */
export default function RangeSlider({
  min,
  max,
  value: [rangeStart, rangeEnd],
  onChange,
  thumbLabels,
}: RangeSliderProps) {
  /** Where a value lies between min and max, from 0 to 1. */
  const toFraction = (value: number) => (value - min) / Math.max(max - min, 1);

  // The center of a thumb travels from half a thumb to half a thumb short of
  // each end of the rail, so the colored part is positioned the same way.
  const travel = `(100% - ${THUMB_SIZE}px)`;
  const fillLeft = `calc(${travel} * ${toFraction(rangeStart)} + ${THUMB_SIZE / 2}px)`;
  const fillWidth = `calc(${travel} * ${toFraction(rangeEnd) - toFraction(rangeStart)})`;

  return (
    <div className="tg-range">
      <div className="tg-rail" />
      <div className="tg-fill" style={{ left: fillLeft, width: fillWidth }} />

      {/* shortcut: the start thumb is raised once it is past the middle, so it
          stays draggable when both thumbs sit at the far right. */}
      <input
        type="range"
        min={min}
        max={max}
        value={rangeStart}
        aria-label={thumbLabels[0]}
        style={{ zIndex: toFraction(rangeStart) > 0.5 ? 2 : 1 }}
        onChange={(event) =>
          // The start cannot pass the end.
          onChange([Math.min(Number(event.target.value), rangeEnd), rangeEnd])
        }
      />
      <input
        type="range"
        min={min}
        max={max}
        value={rangeEnd}
        aria-label={thumbLabels[1]}
        onChange={(event) =>
          // The end cannot pass the start.
          onChange([
            rangeStart,
            Math.max(Number(event.target.value), rangeStart),
          ])
        }
      />
    </div>
  );
}
