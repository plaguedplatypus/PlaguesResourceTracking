// Connect Settings actions to tracker preferences and the affected display controls.
import { normalizeProgressColor, normalizeTrackerSize, type CountPosition, type ItemDisplay, type TrackableSkill } from "../trackerData";
import { settings, updateSetting } from "../trackerSettings";
import type { createSkillTabs } from "./skillTabs";

// Keep visual previews separate from saved changes and manual item editing.
export function createTrackerPreferences(
  tracker: HTMLElement,
  tabs: ReturnType<typeof createSkillTabs>,
  refreshSettings: () => void,
) {
  const { render, updateInventionFilterUi, updateArchFilterUi, updateSkillTabs } = tabs;

  function togglePorters() {
    updateSetting("fishingUsePorters", !settings.fishingUsePorters);

    refreshSettings();
    render();
  }

  function toggleShortNames() {
    updateSetting("shortInventionNames", !settings.shortInventionNames);

    refreshSettings();
    render();
  }

  function updateCountPositionUi() {
    document.body.classList.toggle("counts-left", settings.countPosition === "left");
  }

  function updateItemDisplayUi() {
    document.body.classList.toggle("item-display-list", settings.itemDisplay === "list");
  }

  function setCountPosition(position: CountPosition) {
    if (settings.countPosition === position) return;
    updateSetting("countPosition", position);

    updateCountPositionUi();
    refreshSettings();
  }

  function setItemDisplay(display: ItemDisplay) {
    if (settings.itemDisplay === display) return;
    updateSetting("itemDisplay", display);

    updateItemDisplayUi();
    refreshSettings();
  }

  function toggleAllIcons() {
    updateSetting("showAllTabIcons", !settings.showAllTabIcons);

    refreshSettings();
    render();
  }

  function toggleGoalProgress() {
    updateSetting("showGoalProgress", !settings.showGoalProgress);

    updateGoalDisplayUi();
    refreshSettings();
  }

  function setProgressColor(value: string, persist: boolean) {
    updateSetting("progressColor", normalizeProgressColor(value), persist);
    updateGoalDisplayUi();
  }

  function toggleInventionFilter() {
    updateSetting("showInventionFilter", !settings.showInventionFilter);

    updateInventionFilterUi();
    refreshSettings();
    render();
  }

  function toggleArchFilter() {
    updateSetting("showArchFilter", !settings.showArchFilter);

    updateArchFilterUi();
    refreshSettings();
    render();
  }

  function toggleArchArtefacts() {
    updateSetting("showArchArtefacts", !settings.showArchArtefacts);

    refreshSettings();
    render();
  }

  function setSkillVisible(skill: TrackableSkill, visible: boolean) {
    if (settings.visibleSkills[skill] === visible) return;

    updateSetting("visibleSkills", { ...settings.visibleSkills, [skill]: visible });

    updateSkillTabs();
    refreshSettings();
    render();
  }

  function toggleUnknownSection() {
    updateSetting("hideUnknownSection", !settings.hideUnknownSection);

    refreshSettings();
    render();
  }

  function updateTrackerSizeUi() {
    tracker.style.setProperty("--tracker-size", `${settings.trackerSize}px`);
  }

  function updateGoalDisplayUi() {
    document.body.classList.toggle("hide-goal-progress", !settings.showGoalProgress);
    document.documentElement.style.setProperty("--progress", settings.progressColor);
  }

  function setTrackerSize(value: number, persist: boolean) {
    updateSetting("trackerSize", normalizeTrackerSize(value), persist);
    updateTrackerSizeUi();

    refreshSettings();
  }

  function applyDisplay() {
    updateCountPositionUi();
    updateItemDisplayUi();
    updateTrackerSizeUi();
    updateGoalDisplayUi();
  }

  return {
    applyDisplay,
    actions: {
      togglePorters,
      toggleShortNames,
      setCountPosition,
      setItemDisplay,
      toggleAllIcons,
      toggleGoalProgress,
      setProgressColor,
      toggleInventionFilter,
      toggleArchFilter,
      toggleArchArtefacts,
      setSkillVisible,
      toggleUnknownSection,
      setTrackerSize,
    },
  };
}
