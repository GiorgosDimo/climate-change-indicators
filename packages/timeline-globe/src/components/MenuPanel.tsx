import type { RefObject } from "react";
import type { Catalog } from "../lib/catalog";
import { formatDateForTimeStep } from "../lib/dates";
import { PALETTE_CHOICES, type Palette, type PaletteId } from "../lib/palette";
import type { Indicator, TimeStep } from "../lib/types";
import RangeSlider from "./RangeSlider";

/** The time steps of the buttons in the menu. */
const TIME_STEP_BUTTONS: { timeStep: TimeStep; label: string }[] = [
  { timeStep: "week", label: "Weekly" },
  { timeStep: "month", label: "Monthly" },
  { timeStep: "year", label: "Yearly" },
];

interface MenuPanelProps {
  menuRef: RefObject<HTMLDivElement>;
  catalog: Catalog;
  indicator: Indicator;
  onIndicatorChange: (indicatorId: string) => void;
  isOpen: boolean;
  onToggleOpen: () => void;
  /** The date of the current frame, shown under the title when the menu is closed. */
  frameLabel: string;
  palette: Palette;
  onPaletteChange: (changes: Partial<Palette>) => void;
  /** The first day of every month of the dataset, and the part of them that is selected. */
  availableMonths: string[];
  monthRange: [number, number];
  onMonthRangeChange: (range: [number, number]) => void;
  timeStep: TimeStep;
  onTimeStepChange: (timeStep: TimeStep) => void;
}

/**
 * The menu in the top left corner: dataset, its description, colors, period and
 * time step. The title bar stays visible when the menu is closed.
 */
export default function MenuPanel({
  menuRef,
  catalog,
  indicator,
  onIndicatorChange,
  isOpen,
  onToggleOpen,
  frameLabel,
  palette,
  onPaletteChange,
  availableMonths,
  monthRange,
  onMonthRangeChange,
  timeStep,
  onTimeStepChange,
}: MenuPanelProps) {
  const firstMonth = availableMonths[0];
  const lastMonth = availableMonths[availableMonths.length - 1];

  return (
    <div className="tg-panel tg-menu" ref={menuRef}>
      {/* Title bar: the whole bar opens and closes the menu. */}
      <div className="tg-menu-head" onClick={onToggleOpen}>
        <button
          className="tg-icon"
          aria-label="Toggle menu"
          aria-expanded={isOpen}
        >
          <svg viewBox="0 0 24 24">
            <path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z" />
          </svg>
        </button>
        <div>
          <h1>{catalog.title}</h1>
          {!isOpen && (
            <div
              className="tg-cap tg-muted tg-ellip"
              data-testid="collapsed-name"
            >
              {indicator.name}
              {frameLabel ? ` · ${frameLabel}` : ""}
            </div>
          )}
        </div>
      </div>

      {/* The part of the menu that scrolls. */}
      {isOpen && (
        <div className="tg-menu-body">
          <label className="tg-field">
            <span>Climate indicator</span>
            <select
              value={indicator.id}
              onChange={(event) => onIndicatorChange(event.target.value)}
            >
              {catalog.indicators.map((option, index) => (
                <option key={option.id} value={option.id}>
                  {index + 1}. {option.name}
                </option>
              ))}
            </select>
          </label>

          <div>
            {indicator.about && <p>{indicator.about}</p>}
            {indicator.howto && (
              <p style={{ marginTop: 8 }}>
                <b>How to read it:</b> {indicator.howto}
              </p>
            )}
            {indicator.note && (
              <p
                className="tg-cap tg-muted"
                style={{ marginTop: 8, fontStyle: "italic" }}
              >
                {indicator.note}
              </p>
            )}
          </div>

          <div className="tg-row">
            <label className="tg-field">
              <span>Colours</span>
              <select
                value={palette.id}
                onChange={(event) =>
                  onPaletteChange({ id: event.target.value as PaletteId })
                }
              >
                {PALETTE_CHOICES.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.label}
                  </option>
                ))}
              </select>
            </label>
            {/* The custom palette goes from one chosen color to another. */}
            {palette.id === "custom" &&
              (["low", "high"] as const).map((end) => (
                <input
                  key={end}
                  className="tg-swatch"
                  type="color"
                  value={palette[end]}
                  aria-label={`${end === "low" ? "Low" : "High"} colour`}
                  onChange={(event) =>
                    onPaletteChange({ [end]: event.target.value })
                  }
                />
              ))}
          </div>

          <div>
            <span className="tg-cap tg-muted">Period</span>
            <RangeSlider
              min={0}
              max={availableMonths.length - 1}
              value={monthRange}
              onChange={onMonthRangeChange}
              thumbLabels={["Period start", "Period end"]}
            />
            <div className="tg-bounds tg-cap tg-muted">
              <span>{formatDateForTimeStep(firstMonth, timeStep)}</span>
              <span>{formatDateForTimeStep(lastMonth, timeStep)}</span>
            </div>
          </div>

          {catalog.credit && (
            <span className="tg-cap tg-muted">{catalog.credit}</span>
          )}
        </div>
      )}

      {/* The time step buttons and the tip sit outside the scrolling part, so they are always in view. */}
      {isOpen && (
        <div className="tg-menu-pin">
          <div className="tg-seg" role="group" aria-label="Time step">
            {TIME_STEP_BUTTONS.map((button) => (
              <button
                key={button.timeStep}
                aria-pressed={timeStep === button.timeStep}
                // Weekly needs a daily layer, which not every dataset has.
                disabled={button.timeStep === "week" && !indicator.weekly}
                onClick={() => onTimeStepChange(button.timeStep)}
              >
                {button.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {isOpen && (
        <p className="tg-tip-text">
          Tip: press Play below to watch how this indicator changes over time.
        </p>
      )}
    </div>
  );
}
