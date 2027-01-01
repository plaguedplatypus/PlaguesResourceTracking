// Share GE prices, pending lookups and expiry across tracker views.
type CacheItem = {
  price: number | null;
  checkedAt: number;
};

type LatestResponse = Record<string, { price?: number }>;
const appName = "ResourceTracker";
const priceCacheId = appName + "_PriceCache";
const priceCacheDurationMs = 24 * 60 * 60 * 1000;
let nextPriceExpiry = Infinity;
let priceCache = loadPriceCache();
let onChange: (() => void) | undefined;

// Register the session view's refresh callback once for the app lifetime.
export function onPriceChange(refresh: () => void): void {
  onChange = refresh;
}

// Check the earliest expiry among prices read since the last render.
export function pricesDue(now: number): boolean {
  return now >= nextPriceExpiry;
}

// Collect expiry times for the next table snapshot.
export function resetPriceExpiry(): void {
  nextPriceExpiry = Infinity;
}

const pendingPrices = new Map<string, Promise<void>>();

// Other tracker windows can replace or clear the shared price cache.
window.addEventListener("storage", (event) => {
  if (event.key !== priceCacheId && event.key !== null) return;
  priceCache = loadPriceCache();
  onChange?.();
});

// Share a single outstanding request between the editor and session tables.
export async function ensurePriceForItem(item: string): Promise<void> {
  if (isCoinsItem(item) || getCachedPrice(item) !== undefined) return;
  const priceId = getPriceId(item);
  const pending = pendingPrices.get(priceId);
  if (pending) return pending;
  const request = fetchAndSavePrice(item, priceId);
  pendingPrices.set(priceId, request);
  return request;
}

// Merge on writes so a pending request retains prices saved by another window.
async function fetchAndSavePrice(item: string, priceId: string): Promise<void> {
  try {
    const price = await fetchItemPrice(item).catch(() => null);
    priceCache = loadPriceCache();
    priceCache[priceId] = { price, checkedAt: Date.now() };
    try {
      localStorage.setItem(priceCacheId, JSON.stringify(priceCache));
    } catch (error) {
      console.warn("Price cache save failed", error);
    }
  } finally {
    pendingPrices.delete(priceId);
    onChange?.();
  }
}

// Resolve editor prices through the same cache and pending requests as the tables.
export async function getPrice(item: string): Promise<number | null> {
  const cached = getCachedPrice(item);
  if (cached !== undefined) return cached;
  await ensurePriceForItem(item);
  return getCachedPrice(item) ?? null;
}

// Look up the latest GE price by canonical item name.
async function fetchItemPrice(item: string): Promise<number | null> {
  if (isCoinsItem(item)) return 1;
  const params = new URLSearchParams({ name: toWikiPriceName(item) });
  const response = await fetch(
    "https://api.weirdgloop.org/exchange/history/rs/latest?" + params.toString(),
  );
  if (!response.ok) return null;
  const json = await response.json() as LatestResponse;
  const first = Object.values(json)[0];
  return typeof first?.price === "number" ? first.price : null;
}

// Returns undefined for missing or expired entries and null when a lookup produced no price.
export function getCachedPrice(item: string): number | null | undefined {
  if (isCoinsItem(item)) return 1;
  const entry = priceCache[getPriceId(item)];
  if (!entry || Date.now() - entry.checkedAt >= priceCacheDurationMs) return undefined;
  nextPriceExpiry = Math.min(nextPriceExpiry, entry.checkedAt + priceCacheDurationMs);
  return entry.price;
}

// Read persisted prices at startup, on external changes and before merging writes.
function loadPriceCache(): Record<string, CacheItem> {
  const raw = localStorage.getItem(priceCacheId);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, CacheItem>;
  } catch {
    return {};
  }
}

// Normalize displayed item names for lookup.
function cleanItemNameForPrice(item: string): string {
  return item.replace(/^﴾♦﴿\s*/, "").toLowerCase().replace(/\s+/g, " ").trim();
}

// Use a consistent key for cached and pending prices.
function getPriceId(item: string): string {
  return cleanItemNameForPrice(item);
}

// Convert the display name to the exchange query format.
function toWikiPriceName(item: string): string {
  const cleaned = cleanItemNameForPrice(item);
  return cleaned ? (cleaned.charAt(0).toUpperCase() + cleaned.slice(1)).replace(/\s+/g, "_") : "";
}

// Coins always have a unit value of one GP.
function isCoinsItem(item: string): boolean {
  const cleaned = cleanItemNameForPrice(item);
  return cleaned === "coin" || cleaned === "coins";
}
