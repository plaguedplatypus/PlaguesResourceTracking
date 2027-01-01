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

  // Toggle porter-based fishing tracking and refresh the tracker and Settings.
  function togglePorters() {
    updateSetting("fishingUsePorters", !settings.fishingUsePorters);

    refreshSettings();
    render();
  }

  // Switch between short and full Invention names in the item list.
  function toggleShortNames() {
    updateSetting("shortInventionNames", !settings.shortInventionNames);

    refreshSettings();
    render();
  }

  // Apply the saved count alignment to the tracker layout.
  function updateCountPositionUi() {
    document.body.classList.toggle("counts-left", settings.countPosition === "left");
  }

  // Apply the selected item layout through the document's CSS classes.
  function updateItemDisplayUi() {
    document.body.classList.toggle("item-display-list", settings.itemDisplay === "list");
  }

  // Save a changed count alignment and synchronize both windows.
  function setCountPosition(position: CountPosition) {
    if (settings.countPosition === position) return;
    updateSetting("countPosition", position);

    updateCountPositionUi();
    refreshSettings();
  }

  // Save a changed layout and synchronize both windows.
  function setItemDisplay(display: ItemDisplay) {
    if (settings.itemDisplay === display) return;
    updateSetting("itemDisplay", display);

    updateItemDisplayUi();
    refreshSettings();
  }

  // Toggle item icons on the All tab and redraw the list.
  function toggleAllIcons() {
    updateSetting("showAllTabIcons", !settings.showAllTabIcons);

    refreshSettings();
    render();
  }

  // Update goal progress visibility in the tracker and Settings.
  function toggleGoalProgress() {
    updateSetting("showGoalProgress", !settings.showGoalProgress);

    updateGoalDisplayUi();
    refreshSettings();
  }

  // Preview a normalized progress color and save it only when requested.
  function setProgressColor(value: string, persist: boolean) {
    updateSetting("progressColor", normalizeProgressColor(value), persist);
    updateGoalDisplayUi();
  }

  // Toggle the Invention filter control and redraw the affected list.
  function toggleInventionFilter() {
    updateSetting("showInventionFilter", !settings.showInventionFilter);

    updateInventionFilterUi();
    refreshSettings();
    render();
  }

  // Toggle the dig site filter control and redraw the affected list.
  function toggleArchFilter() {
    updateSetting("showArchFilter", !settings.showArchFilter);

    updateArchFilterUi();
    refreshSettings();
    render();
  }

  // Toggle artefact visibility and refresh the item list.
  function toggleArchArtefacts() {
    updateSetting("showArchArtefacts", !settings.showArchArtefacts);

    refreshSettings();
    render();
  }

  // Save one skill's visibility and reconcile the tabs before rendering items.
  function setSkillVisible(skill: TrackableSkill, visible: boolean) {
    if (settings.visibleSkills[skill] === visible) return;

    updateSetting("visibleSkills", { ...settings.visibleSkills, [skill]: visible });

    updateSkillTabs();
    refreshSettings();
    render();
  }

  // Toggle the separate Unknown section on the All tab.
  function toggleUnknownSection() {
    updateSetting("hideUnknownSection", !settings.hideUnknownSection);

    refreshSettings();
    render();
  }

  // Apply the current tracker size in pixels.
  function updateTrackerSizeUi() {
    tracker.style.setProperty("--tracker-size", `${settings.trackerSize}px`);
  }

  // Apply goal visibility and color to existing rows through CSS.
  function updateGoalDisplayUi() {
    document.body.classList.toggle("hide-goal-progress", !settings.showGoalProgress);
    document.documentElement.style.setProperty("--progress", settings.progressColor);
  }

  // Preview a supported tracker size and save it only when requested.
  function setTrackerSize(value: number, persist: boolean) {
    updateSetting("trackerSize", normalizeTrackerSize(value), persist);
    updateTrackerSizeUi();

    refreshSettings();
  }

  // Apply the current layout and goal styles without writing preferences.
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
