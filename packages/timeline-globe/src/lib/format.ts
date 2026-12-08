import type { LayerSource } from "./types";

const KELVIN_OFFSET = 273.15;

/** A number with a sensible number of digits: 270, 27.1, 0.0035. */
export function formatNumber(value: number): string {
  const size = Math.abs(value);
  if (size >= 100) {
    return value.toFixed(0);
  }
  if (size >= 1) {
    return value.toFixed(1);
  }
  return value.toPrecision(2);
}

/**
 * The text shown for a value. Temperatures are always degrees Celsius with
 * Fahrenheit in brackets, whatever unit the legend uses.
 */
export function formatValue(
  source: Pick<LayerSource, "unit" | "scale">,
  value: number,
  legendUnits: string
): string {
  if (legendUnits === "K" || legendUnits === "°C") {
    const celsius = legendUnits === "K" ? value - KELVIN_OFFSET : value;
    const fahrenheit = (celsius * 9) / 5 + 32;
    return `${celsius.toFixed(1)} °C (${fahrenheit.toFixed(1)} °F)`;
  }

  // A scale converts the legend's values (e.g. mm/hr to mm/day) and brings its own unit.
  if (source.scale) {
    return `${formatNumber(value * source.scale)} ${source.unit ?? ""}`.trim();
  }

  const unit = legendUnits || source.unit || "";
  return `${formatNumber(value)} ${unit}`.trim();
}
