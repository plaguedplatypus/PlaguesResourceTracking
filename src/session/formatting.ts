// Format session values consistently across tables, CSV and the item editor.
// Display a duration in hours, minutes and seconds without wrapping at midnight.
export function formatElapsed(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return [
    Math.floor(seconds / 3600),
    Math.floor((seconds % 3600) / 60),
    seconds % 60,
  ].map((part) => String(part).padStart(2, "0")).join(":");
}

// Round hourly item rates for display only.
export function formatPerHour(value: number): string {
  return Number.isFinite(value) && value > 0 ? Math.round(value).toLocaleString() : "0";
}

// Distinguish pending prices from unavailable prices.
export function formatPriceValue(price: number | null | undefined, value: number | null): string {
  if (price === undefined) return "...";
  return price === null || value === null ? "—" : formatGp(value);
}

// Format available GP rates for the session tables.
export function formatGpPerHour(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "—" : formatGp(value);
}

// Abbreviate larger GP amounts using the tracker thresholds.
export function formatGp(value: number): string {
  const rounded = Math.round(value);
  if (rounded >= 1_000_000_000) return trimDecimal(rounded / 1_000_000_000) + "b";
  if (rounded >= 1_000_000) return trimDecimal(rounded / 1_000_000) + "m";
  if (rounded >= 10_000) return trimDecimal(rounded / 1_000) + "k";
  return rounded.toLocaleString();
}

// Remove a trailing zero from abbreviated amounts.
function trimDecimal(value: number): string {
  return value.toFixed(1).replace(/\.0$/, "");
}

// Capitalize session item names for display and export.
export function titleCase(value: string): string {
  return value.replace(/(^|[\s-])([a-z])/g, (_match, prefix, char) =>
    prefix + char.toUpperCase());
}
