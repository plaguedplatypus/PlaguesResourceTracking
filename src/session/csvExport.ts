// Download a consistent daily snapshot using the same prices and metrics as the tables.
import { ensurePriceForItem, getCachedPrice } from "../pricing/gePrices";
import { dayKey } from "./history";
import { dailySnapshots, hasSessionData } from "./sessionTracker";
import { getItemMetrics } from "./rates";
import { titleCase } from "./formatting";

// Export the same daily item rates as the table, retaining the day's active_seconds column.
export async function exportSessionCsv(): Promise<void> {
  const summaries = dailySnapshots();
  if (!hasSessionData()) return;

  const rows: Array<Array<string | number>> = [[
    "date", "item", "skill", "source", "count", "active_seconds",
    "per_hour", "unit_price",
    "value", "gp_per_hour",
  ]];

  const today = dayKey(Date.now());
  for (const { date, summary } of summaries) {
    for (const item of Object.values(summary.items)) {
      if (getCachedPrice(item.displayName) === undefined) await ensurePriceForItem(item.displayName);
      const { price, value, perHour, gpHour } = getItemMetrics(item, summary);
      rows.push([
        date,
        titleCase(item.displayName),
        item.skill ?? "",
        item.source ?? "",
        item.count,
        Math.round(summary.activeMs / 1000),
        perHour === null ? "" : roundCsv(perHour),
        typeof price === "number" ? price : "",
        value ?? "",
        gpHour === null ? "" : roundCsv(gpHour),
      ]);
    }
  }

  const csv = rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n") + "\r\n";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "Resource-Tracker-daily-" + today + ".csv";
  link.click();
  URL.revokeObjectURL(url);
}

// Keep up to three decimal places in exported rates.
function roundCsv(value: number): number {
  return Math.round(value * 1000) / 1000;
}

// Quote fields containing CSV delimiters or line breaks.
function escapeCsv(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}
