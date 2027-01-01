// Compute item and aggregate rates for the editor, tables and CSV export.
import { getCachedPrice } from "../pricing/gePrices";
import type { Item, Summary } from "./history";

const msPerHour = 60 * 60 * 1000;
// Use unrounded rates for the editor's ETA, sorting and value calculations.
export function getItemRate(count: number, activeMs: number): number | null {
  return activeMs > 0 ? count * msPerHour / activeMs : null;
}
// Legacy rows without item timing retain the day's active time as their denominator.
export function getItemMetrics(item: Item, summary: Summary) {
  const price = getCachedPrice(item.displayName);
  const value = typeof price === "number" ? price * item.count : null;
  const perHour = getItemRate(item.count, item.activeMs ?? summary.activeMs);
  const gpHour = typeof price === "number" && perHour !== null ? price * perHour : null;
  return { item, price, value, perHour, gpHour };
}

// Use overall active time for GP/hr because item intervals can overlap.
export function getTotal(summary: Summary) {
  let value = 0;
  let loading = false;
  for (const item of Object.values(summary.items)) {
    const price = getCachedPrice(item.displayName);
    if (price === undefined) loading = true;
    if (typeof price === "number") value += item.count * price;
  }
  const hours = summary.activeMs / msPerHour;
  return { value, loading, gpHour: hours > 0 ? value / hours : null };
}

// Round up to the first whole second at which the remaining goal is met.
export function goalSeconds(remaining: number, rate: number): number {
  return Math.ceil(remaining / rate * 3600);
}
