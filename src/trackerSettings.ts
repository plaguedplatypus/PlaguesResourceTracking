// Keep the tracker's current preferences separate from temporary editor and menu state.
import {
  getSaveData, saveSetting, normalizePreferences, type SaveData, type TrackedItem, type SkillType,
} from "./trackerData";

// Read the initial tab and sort order without retaining a second copy of saved items.
function initialSettings() {
  const saved = getSaveData();
  const activeTab: SkillType = saved.activeTab === "other" ? "all" : saved.activeTab || "all";
  return { ...normalizePreferences(saved), activeTab, sortMode: saved.sortMode || "recent" };
}

const current = initialSettings();

export const settings: Readonly<typeof current> = current;

// Slider and color previews affect the live display before the final change is saved.
export function updateSetting<K extends keyof typeof current>(
  key: K,
  value: (typeof current)[K] & SaveData[K],
  persist = true,
): void {
  current[key] = value;
  if (persist) saveSetting(key, value);
}

// Imports preserve the selected tab and sort mode of the running app.
export function applySavedSettings(data: SaveData): void {
  Object.assign(current, normalizePreferences(data));
}

// Match the selected skill independently of filters.
export function isItemInActiveTab(itemData: TrackedItem) {
  return settings.activeTab === "all" ||
    (itemData.skill || "other") === settings.activeTab;
}
