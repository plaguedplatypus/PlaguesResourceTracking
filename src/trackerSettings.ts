// Keep the tracker's current preferences separate from temporary editor and menu state.
import { getSaveData, normalizeProgressColor, normalizeSkillSelection, trackerSizeDefault, type SaveData, type TrackedItem, type SkillType, type ItemDisplay, type CountPosition } from "./trackerData";

// Resolve display defaults consistently at startup and after importing a backup.
function preferences(data: SaveData) {
  return {
    fishingUsePorters: data.fishingUsePorters ?? true,
    shortInventionNames: data.shortInventionNames ?? false,
    countPosition: data.countPosition === "left" ? "left" : "right" as CountPosition,
    itemDisplay: data.itemDisplay === "list" ? "list" : "card" as ItemDisplay,
    showAllTabIcons: data.showAllTabIcons ?? true,
    showGoalProgress: data.showGoalProgress ?? true,
    progressColor: normalizeProgressColor(data.progressColor),
    showInventionFilter: data.showInventionFilter ?? true,
    showArchFilter: data.showArchFilter ?? true,
    showArchArtefacts: data.showArchArtefacts ?? true,
    visibleSkills: normalizeSkillSelection(data.visibleSkills),
    hideUnknownSection: data.hideUnknownSection ?? true,
    trackerSize: data.trackerSize ?? trackerSizeDefault,
  };
}

const saved = getSaveData();
export const settings = {
  ...preferences(saved),
  activeSkillTab: (saved.activeTab === "other" ? "all" : saved.activeTab || "all") as SkillType,
  sortMode: saved.sortMode || "recent",
};

// Imports preserve the selected tab and sort mode of the running app.
export function applySavedSettings(data: SaveData): void {
  Object.assign(settings, preferences(data));
}

// Match the selected skill independently of filters.
export function isItemInActiveTab(itemData: TrackedItem) {
  return settings.activeSkillTab === "all" ||
    (itemData.skill || "other") === settings.activeSkillTab;
}
