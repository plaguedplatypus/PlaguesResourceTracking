import { createChatPoll } from "./chat/chatPoll";
import { isItemInActiveTab } from "./trackerSettings";
import { settings, applySavedSettings } from "./trackerSettings";
import { createItemList, filters, type InventionFilter, type ArchFilter } from "./ui/itemList";
import { createManualMenu } from "./ui/manualItemMenu";
import { titleCase } from "./ui/itemLabels";

import { clearSession, getActivityExport, getHistoryDays, hasSession, hasSessionData, importActivity, setHistoryDays, } from "./session/sessionTracker";
import { exportSessionCsv } from "./session/csvExport";

import { trackerVersion } from "./updates/updateNotes";
import { showPatchNotes, } from "./updates/patchNotes";
import { createSettingsWindow } from "./ui/Settings";
import { getSaveData, normalizeProgressColor, normalizeSaveData, normalizeTrackerSize, saveData, saveSetting, type CountPosition, type ItemDisplay, type SkillType, type TrackableSkill, } from "./trackerData";

import "./ui/style.css";

const messageDurationMs = 5000;

const tabsToggleButton = document.querySelector(".tabs-toggle",) as HTMLElement | null;

const skillTabs = document.querySelector(".skill-tabs") as HTMLElement;
const skillScrollLeft = document.querySelector(".skill-scroll-left",) as HTMLButtonElement;
const skillScrollRight = document.querySelector(".skill-scroll-right",) as HTMLButtonElement;

const appCog = document.querySelector(".app-cog") as HTMLElement;
const sessionQuickButton = document.querySelector(".session-quick-button",) as HTMLElement | null;

const tracker = document.querySelector(".tracker") as HTMLElement;
const message = document.querySelector(".tracker-message") as HTMLElement;
const tabToolbar = document.querySelector(".tab-toolbar") as HTMLElement;
const tabActions = document.querySelector(".tab-actions") as HTMLElement;
const tabResetButton = document.querySelector(".tab-reset-button",) as HTMLButtonElement;
const tabActionsMenu = document.querySelector(".tab-actions-menu",) as HTMLElement;
const tabActionsTitle = document.querySelector(".tab-actions-title",) as HTMLElement;
const tabClearButton = document.querySelector(".tab-clear-button",) as HTMLButtonElement;
const tabResetCountsButton = document.querySelector(".tab-reset-counts-button",) as HTMLButtonElement;
const sortButton = document.querySelector(".sort-button") as HTMLElement;
const sortTitle = document.querySelector(".sort-title") as HTMLElement;

const inventionFilters = document.querySelector(".invention-filters",) as HTMLElement;
const inventionFilterButton = document.querySelector(".invention-filter-cycle",) as HTMLElement;

const divinationAdd = document.querySelector(".divination-add",) as HTMLElement;

const hunterAdd = document.querySelector(".hunter-add",) as HTMLElement;

const archFilters = document.querySelector(".archaeology-filters",) as HTMLElement;
const archFilterButton = document.querySelector(".archaeology-filter-cycle",) as HTMLElement;

let tabsCollapsed = false;
let messageTimer: number | undefined;

const archFilterCycle: ReadonlyArray<{
  filter: ArchFilter;
  label: string;
}> = [
    { filter: "all", label: "All" },
    { filter: "Kharid-et", label: "Kharid-et" },
    { filter: "Infernal Source", label: "Infernal Source" },
    { filter: "Everlight", label: "Everlight" },
    { filter: "Senntisten", label: "Senntisten" },
    { filter: "Stormguard", label: "Stormguard" },
    { filter: "Daemonheim", label: "Daemonheim" },
    { filter: "Warforge", label: "Warforge" },
    { filter: "Orthen", label: "Orthen" },
    { filter: "Moonrise", label: "Moonrise" },
  ];
const inventionFilterCycle: ReadonlyArray<{
  filter: InventionFilter;
  label: string;
}> = [
    { filter: "all", label: "All" },
    { filter: "ancient", label: "Ancient" },
    { filter: "rare", label: "Rare" },
    { filter: "uncommon", label: "Uncommon" },
    { filter: "common", label: "Common" },
  ];

const inventionMenu = createManualMenu("invention", () => render());
const divinationMenu = createManualMenu("divination", () => render());
const hunterMenu = createManualMenu("hunter", () => render());
const { editor, render } = createItemList(tracker, updateTabToolbar, showMessage, skill => {
  if (skill === "invention") inventionMenu.update();
  if (skill === "divination") divinationMenu.update();
  if (skill === "hunter") hunterMenu.update();
});

const chat = createChatPoll(render, () => settingsWindow.refresh(), showMessage);
const settingsWindow = createSettingsWindow({
  getState: () => ({
    chatTypes: chat.chatTypes(),
    selectedChat: getSaveData().chat || "0",
    fishingUsePorters: settings.fishingUsePorters,
    shortInventionNames: settings.shortInventionNames,
    countPosition: settings.countPosition,
    itemDisplay: settings.itemDisplay,
    showAllTabIcons: settings.showAllTabIcons,
    showGoalProgress: settings.showGoalProgress,
    progressColor: settings.progressColor,
    showInventionFilter: settings.showInventionFilter,
    showArchFilter: settings.showArchFilter,
    showArchArtefacts: settings.showArchArtefacts,
    trackedSkills: settings.visibleSkills,
    hideUnknownSection: settings.hideUnknownSection,
    trackerSize: settings.trackerSize,
    historyDays: getHistoryDays(),
    hasSession: hasSession(),
    canExportSession: hasSessionData(),
    version: trackerVersion,
  }),
  selectChat: chat.selectChat,
  findChat: chat.findChat,
  clearSession,
  exportSessionCsv,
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
  setHistoryDays,
  exportData,
  importData,
  showPatchNotes,
});

chat.start();
window.addEventListener("pagehide", event => {
  if (!event.persisted) chat.stop();
});

if (window.alt1) {
  alt1.identifyAppUrl("./appconfig.json");
} else {
  const appUrl = `alt1://addapp/${new URL("./appconfig.json", document.location.href).href}`;
  showMessage(
    `Alt1 not detected. <a href='${appUrl}'>Add this app to Alt1</a>`,
    true,
  );
}

function showMessage(text: string, markup = false) {
  window.clearTimeout(messageTimer);

  if (markup) {
    message.innerHTML = text;
  } else {
    message.innerText = text;
  }

  message.hidden = false;
  messageTimer = window.setTimeout(() => {
    message.replaceChildren();
    message.hidden = true;
  }, messageDurationMs);
}

function updateTabsCollapsedUi() {
  document.body.classList.toggle("tabs-collapsed", tabsCollapsed);

  if (!tabsToggleButton) return;

  tabsToggleButton.innerText = tabsCollapsed ? "+" : "−";
  tabsToggleButton.title = tabsCollapsed ? "Exit Compact Mode" : "Compact Mode";
}

function togglePorters() {
  settings.fishingUsePorters = !settings.fishingUsePorters;
  saveSetting("fishingUsePorters", settings.fishingUsePorters);

  settingsWindow.refresh();
  render();
}

function toggleShortNames() {
  settings.shortInventionNames = !settings.shortInventionNames;
  saveSetting("shortInventionNames", settings.shortInventionNames);

  settingsWindow.refresh();
  render();
}

function updateCountPositionUi() {
  document.body.classList.toggle("counts-left", settings.countPosition === "left");
}

function updateItemDisplayUi() {
  document.body.classList.toggle("item-display-list", settings.itemDisplay === "list");
}

function isTabVisible(skill: Exclude<SkillType, "all">) {
  return skill === "seren"
    ? settings.visibleSkills.seren || settings.visibleSkills.fire
    : settings.visibleSkills[skill];
}

function setCountPosition(position: CountPosition) {
  if (settings.countPosition === position) return;
  settings.countPosition = position;
  saveSetting("countPosition", settings.countPosition);

  updateCountPositionUi();
  settingsWindow.refresh();
}

function setItemDisplay(display: ItemDisplay) {
  if (settings.itemDisplay === display) return;
  settings.itemDisplay = display;
  saveSetting("itemDisplay", settings.itemDisplay);

  updateItemDisplayUi();
  settingsWindow.refresh();
}

function toggleAllIcons() {
  settings.showAllTabIcons = !settings.showAllTabIcons;
  saveSetting("showAllTabIcons", settings.showAllTabIcons);

  settingsWindow.refresh();
  render();
}

function toggleGoalProgress() {
  settings.showGoalProgress = !settings.showGoalProgress;
  saveSetting("showGoalProgress", settings.showGoalProgress);

  updateGoalDisplayUi();
  settingsWindow.refresh();
}

function setProgressColor(value: string, persist: boolean) {
  settings.progressColor = normalizeProgressColor(value);
  updateGoalDisplayUi();

  if (persist) {
    saveSetting("progressColor", settings.progressColor);
  }
}

function toggleInventionFilter() {
  settings.showInventionFilter = !settings.showInventionFilter;
  saveSetting("showInventionFilter", settings.showInventionFilter);

  updateInventionFilterUi();
  settingsWindow.refresh();
  render();
}

function toggleArchFilter() {
  settings.showArchFilter = !settings.showArchFilter;
  saveSetting("showArchFilter", settings.showArchFilter);

  updateArchFilterUi();
  settingsWindow.refresh();
  render();
}

function toggleArchArtefacts() {
  settings.showArchArtefacts = !settings.showArchArtefacts;
  saveSetting("showArchArtefacts", settings.showArchArtefacts);

  settingsWindow.refresh();
  render();
}

function setSkillVisible(skill: TrackableSkill, visible: boolean) {
  if (settings.visibleSkills[skill] === visible) return;

  settings.visibleSkills = {
    ...settings.visibleSkills,
    [skill]: visible,
  };
  saveSetting("visibleSkills", settings.visibleSkills);

  updateSkillTabs();
  settingsWindow.refresh();
  render();
}

function toggleUnknownSection() {
  settings.hideUnknownSection = !settings.hideUnknownSection;
  saveSetting("hideUnknownSection", settings.hideUnknownSection);

  settingsWindow.refresh();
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
  settings.trackerSize = normalizeTrackerSize(value);
  updateTrackerSizeUi();

  if (persist) {
    saveSetting("trackerSize", settings.trackerSize);
  }

  settingsWindow.refresh();
}

function updateInventionFilterUi() {
  if (!inventionFilters) return;

  const visible = settings.activeSkillTab === "invention" && settings.showInventionFilter;
  inventionFilters.classList.toggle("visible", visible);

  if (!visible) {
    inventionMenu.close();
  }
}

function updateDivinationAddUi() {
  const visible = settings.activeSkillTab === "divination";
  divinationAdd.classList.toggle("visible", visible);

  if (!visible) {
    divinationMenu.close();
  }
}

function updateHunterAddUi() {
  const visible = settings.activeSkillTab === "hunter";
  hunterAdd.classList.toggle("visible", visible);

  if (!visible) {
    hunterMenu.close();
  }
}

function updateArchFilterUi() {
  if (!archFilters) return;

  archFilters.classList.toggle(
    "visible",
    settings.activeSkillTab === "archaeology" && settings.showArchFilter,
  );
}

function updateSkillTabs() {
  const enabledSkills = (Object.keys(settings.visibleSkills) as TrackableSkill[]).filter(
    (skill): skill is Exclude<SkillType, "all"> =>
      skill !== "fire" && isTabVisible(skill),
  );
  const showAllTab = enabledSkills.length !== 1;

  document.querySelectorAll<HTMLElement>(".skill-tab").forEach((tab) => {
    if (tab.dataset.skill === "all") {
      tab.hidden = !showAllTab;
      return;
    }

    const skill = tab.dataset.skill as Exclude<SkillType, "all"> | undefined;
    if (!skill) return;
    tab.hidden = !isTabVisible(skill);
  });

  const nextActiveTab =
    settings.activeSkillTab === "all" && enabledSkills.length === 1
      ? enabledSkills[0]
      : settings.activeSkillTab !== "all" && !isTabVisible(settings.activeSkillTab)
        ? enabledSkills.length === 1
          ? enabledSkills[0]
          : "all"
        : settings.activeSkillTab;

  if (nextActiveTab !== settings.activeSkillTab) {
    settings.activeSkillTab = nextActiveTab;
    saveSetting("activeTab", settings.activeSkillTab);

    document.querySelectorAll<HTMLElement>(".skill-tab").forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.skill === settings.activeSkillTab);
    });
    updateInventionFilterUi();
    updateDivinationAddUi();
    updateHunterAddUi();
    updateArchFilterUi();
    settingsWindow.refresh();
  }

  updateSkillTabScrollButtons();
}

function updateArchFilterButton() {
  if (!archFilterButton) return;

  const activeFilter = archFilterCycle.find(
    (entry) => entry.filter === filters.archFilter,
  );
  archFilterButton.innerText = `Dig Site: ${activeFilter!.label}`;
}

function updateInventionFilterButton() {
  if (!inventionFilterButton) return;

  const activeFilter = inventionFilterCycle.find(
    (entry) => entry.filter === filters.inventionFilter,
  );
  inventionFilterButton.innerText = `Filter: ${activeFilter!.label}`;
}

function updateTabToolbar(hasItems: boolean) {
  const hasControls =
    (settings.activeSkillTab === "invention" && settings.showInventionFilter) ||
    (settings.activeSkillTab === "archaeology" && settings.showArchFilter) ||
    settings.activeSkillTab === "divination" ||
    settings.activeSkillTab === "hunter";
  const hasSections = settings.activeSkillTab === "invention" ||
    settings.activeSkillTab === "archaeology" ||
    settings.activeSkillTab === "divination" ||
    settings.activeSkillTab === "hunter";

  tabToolbar.hidden = !hasItems && !hasControls;
  tabActions.hidden = !hasItems;
  if (!hasItems) closeTabActionsMenu();
  tabResetCountsButton.disabled = !hasCountsInTab();
  tabActionsTitle.textContent = `${getActiveTabLabel()}:`;
  tabToolbar.classList.toggle("has-sort-title", !hasSections);
  sortTitle.hidden = hasSections;
  sortTitle.textContent = getSortedGroupLabel();
}

function getActiveTabLabel() {
  if (settings.activeSkillTab === "all") return "All Items";
  if (settings.activeSkillTab === "seren") return "Spirits Rewards";

  return titleCase(settings.activeSkillTab);
}

function getSortedGroupLabel() {
  if (settings.sortMode === "recent") return "Recent";
  if (settings.sortMode === "alpha") return "A-Z";
  return "Count";
}

function getSkillTabScrollStep() {
  const tab = skillTabs.querySelector(".skill-tab") as HTMLElement | null;
  if (!tab) return 28;

  const styles = getComputedStyle(skillTabs);
  const gap = parseFloat(styles.columnGap) || 0;

  return tab.getBoundingClientRect().width + gap;
}

function updateSkillTabScrollButtons() {
  const maxScrollLeft = skillTabs.scrollWidth - skillTabs.clientWidth;

  const hasOverflow = maxScrollLeft > 1;

  skillScrollLeft.hidden = !hasOverflow || skillTabs.scrollLeft <= 1;

  skillScrollRight.hidden =
    !hasOverflow || skillTabs.scrollLeft >= maxScrollLeft - 1;
}

skillScrollLeft.addEventListener("click", () => {
  skillTabs.scrollBy({
    left: -getSkillTabScrollStep(),
    behavior: "smooth",
  });
});

skillScrollRight.addEventListener("click", () => {
  skillTabs.scrollBy({
    left: getSkillTabScrollStep(),
    behavior: "smooth",
  });
});

skillTabs.addEventListener("scroll", updateSkillTabScrollButtons);

new ResizeObserver(() => {
  updateSkillTabScrollButtons();
  inventionMenu.position();
  divinationMenu.position();
  hunterMenu.position();
}).observe(skillTabs);

requestAnimationFrame(updateSkillTabScrollButtons);

document.querySelectorAll(".skill-tab").forEach((tab) => {
  tab.addEventListener("click", (e: Event) => {
    const target = e.currentTarget as HTMLElement;

    settings.activeSkillTab = (target.dataset.skill as SkillType) || "all";
    saveSetting("activeTab", settings.activeSkillTab);

    document.querySelectorAll(".skill-tab").forEach((btn) => {
      btn.classList.remove("active");
    });

    target.classList.add("active");

    closeTabActionsMenu();
    editor.clearDrafts();
    updateInventionFilterUi();
    updateDivinationAddUi();
    updateHunterAddUi();
    updateArchFilterUi();
    settingsWindow.refresh();
    render();
  });
});

function cycleSortMode() {
  settings.sortMode =
    settings.sortMode === "recent" ? "alpha" : settings.sortMode === "alpha" ? "count" : "recent";
  saveSetting("sortMode", settings.sortMode);

  render();
}

function clearTab() {
  const data = getSaveData();
  editor.clearDrafts();

  if (settings.activeSkillTab === "all") {
    data.items = {};
    editor.close();

    saveData(data);
    inventionMenu.update();
    divinationMenu.update();
    hunterMenu.update();
    render();
    return;
  }

  for (const item of Object.keys(data.items)) {
    if (isItemInActiveTab(data.items[item])) {
      delete data.items[item];

      if (editor.isOpen(item)) {
        editor.close();
      }
    }
  }

  saveData(data);
  inventionMenu.update();
  divinationMenu.update();
  hunterMenu.update();
  render();
}

function hasItemsInTab() {
  const items = Object.values(getSaveData().items);

  return items.some(isItemInActiveTab);
}

function hasCountsInTab() {
  return Object.values(getSaveData().items).some(
    (item) => item.count !== 0 && isItemInActiveTab(item),
  );
}

function resetTabCounts() {
  const data = getSaveData();
  editor.cancelCount();

  for (const item of Object.values(data.items)) {
    if (isItemInActiveTab(item)) {
      item.count = 0;
    }
  }

  saveData(data);
  render();
}

function toggleTabActionsMenu() {
  if (!hasItemsInTab()) return;

  tabActionsMenu.hidden = !tabActionsMenu.hidden;
  tabResetButton.setAttribute("aria-expanded", String(!tabActionsMenu.hidden));
  tabResetCountsButton.disabled = !hasCountsInTab();
}

function closeTabActionsMenu() {
  tabActionsMenu.hidden = true;
  tabResetButton.setAttribute("aria-expanded", "false");
}

function exportData() {
  const data = getSaveData();

  const blob = new Blob([JSON.stringify({ ...data, activity: getActivityExport() }, null, 2)], {
    type: "application/json",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "Resource-Tracker-save.json";
  link.click();
  URL.revokeObjectURL(url);
}

function importData(file: File) {
  const reader = new FileReader();

  reader.onload = function () {
    try {
      const imported = JSON.parse(reader.result as string);
      const data = normalizeSaveData(imported);

      if (imported && typeof imported === "object" && "activity" in imported) {
        importActivity(imported.activity, data.historyDays ?? getHistoryDays());
      }
      saveData(data);
      setHistoryDays(data.historyDays ?? getHistoryDays());
      editor.close();
      applySavedSettings(data);

      updateCountPositionUi();
      updateItemDisplayUi();
      updateInventionFilterUi();
      updateDivinationAddUi();
      updateHunterAddUi();
      updateArchFilterUi();
      updateSkillTabs();
      inventionMenu.update();
      divinationMenu.update();
      hunterMenu.update();
      updateTrackerSizeUi();
      updateGoalDisplayUi();
      settingsWindow.refresh();
      render();
    } catch {
      showMessage("Import failed.");
    }
  };

  reader.readAsText(file);
}

document.querySelectorAll(".skill-tab").forEach((btn) => {
  btn.classList.remove("active");
});

const savedTabButton = document.querySelector(
  `.skill-tab[data-skill="${settings.activeSkillTab}"]`,
);

if (savedTabButton) {
  savedTabButton.classList.add("active");
}

updateInventionFilterButton();
updateInventionFilterUi();
updateArchFilterButton();
updateArchFilterUi();
updateSkillTabs();
inventionMenu.update();
updateDivinationAddUi();
divinationMenu.update();
updateHunterAddUi();
hunterMenu.update();
settingsWindow.refresh();
updateTabsCollapsedUi();
updateCountPositionUi();
updateItemDisplayUi();
updateTrackerSizeUi();
updateGoalDisplayUi();
updateSkillTabScrollButtons();
render();

tabsToggleButton?.addEventListener("click", function () {
  tabsCollapsed = !tabsCollapsed;
  updateTabsCollapsedUi();
});

appCog?.addEventListener("click", function () {
  settingsWindow.show("general");
});

sessionQuickButton?.addEventListener("click", () => {
  settingsWindow.show("session");
});

tabResetButton?.addEventListener("click", toggleTabActionsMenu);
tabClearButton?.addEventListener("click", () => {
  closeTabActionsMenu();
  clearTab();
});
tabResetCountsButton?.addEventListener("click", () => {
  if (tabResetCountsButton.disabled) return;
  closeTabActionsMenu();
  resetTabCounts();
});

document.addEventListener("click", (event) => {
  if (!tabActionsMenu.hidden && !tabActions.contains(event.target as Node)) {
    closeTabActionsMenu();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || tabActionsMenu.hidden) return;
  event.preventDefault();
  closeTabActionsMenu();
  tabResetButton.focus();
});

sortButton?.addEventListener("click", cycleSortMode);

inventionFilterButton?.addEventListener("click", () => {
  const currentIndex = inventionFilterCycle.findIndex(
    (entry) => entry.filter === filters.inventionFilter,
  );
  const nextIndex = (currentIndex + 1) % inventionFilterCycle.length;
  filters.inventionFilter = inventionFilterCycle[nextIndex].filter;

  updateInventionFilterButton();
  inventionMenu.update();
  render();
});

archFilterButton?.addEventListener("click", () => {
  const currentIndex = archFilterCycle.findIndex(
    (entry) => entry.filter === filters.archFilter,
  );
  const nextIndex = (currentIndex + 1) % archFilterCycle.length;
  filters.archFilter = archFilterCycle[nextIndex].filter;

  updateArchFilterButton();
  render();
});
