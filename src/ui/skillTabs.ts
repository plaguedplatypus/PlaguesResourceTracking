// Own skill navigation, filters, manual add menus and tab-level count actions.
import { getSaveData, saveData, type SkillType, type TrackableSkill } from "../trackerData";
import { settings, isItemInActiveTab, updateSetting } from "../trackerSettings";
import { createItemList, type ItemFilters, type InventionFilter, type ArchFilter } from "./itemList";
import { createManualMenu } from "./manualItemMenu";
import { titleCase } from "./itemLabels";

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

// Bind controls once and defer the initial tab selection until Settings is connected.
export function createSkillTabs(
  tracker: HTMLElement,
  showMessage: (text: string) => void,
  refreshSettings: () => void,
) {
  const tabsToggleButton = document.querySelector(".tabs-toggle",) as HTMLElement | null;

  const skillTabs = document.querySelector(".skill-tabs") as HTMLElement;
  const skillScrollLeft = document.querySelector(".skill-scroll-left",) as HTMLButtonElement;
  const skillScrollRight = document.querySelector(".skill-scroll-right",) as HTMLButtonElement;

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
  const filters: ItemFilters = { inventionFilter: "all", archFilter: "all" };
  const inventionMenu = createManualMenu("invention", () => render(), () => filters.inventionFilter);
  const divinationMenu = createManualMenu("divination", () => render());
  const hunterMenu = createManualMenu("hunter", () => render());
  const { editor, render } = createItemList(tracker, filters, updateTabToolbar, showMessage, skill => {
    if (skill === "invention") inventionMenu.update();
    if (skill === "divination") divinationMenu.update();
    if (skill === "hunter") hunterMenu.update();
  });

  // Synchronize the tab strip and its collapse control.
  function updateTabsCollapsedUi() {
    document.body.classList.toggle("tabs-collapsed", tabsCollapsed);

    if (!tabsToggleButton) return;

    tabsToggleButton.innerText = tabsCollapsed ? "+" : "−";
    tabsToggleButton.title = tabsCollapsed ? "Exit Compact Mode" : "Compact Mode";
  }

  // Check whether the current skill preferences allow this tab.
  function isTabVisible(skill: Exclude<SkillType, "all">) {
    return skill === "seren"
      ? settings.visibleSkills.seren || settings.visibleSkills.fire
      : settings.visibleSkills[skill];
  }

  // Show the Invention filter only when enabled on its tab.
  function updateInventionFilterUi() {
    if (!inventionFilters) return;

    const visible = settings.activeTab === "invention" && settings.showInventionFilter;
    inventionFilters.classList.toggle("visible", visible);

    if (!visible) {
      inventionMenu.close();
    }
  }

  // Keep the Divination add menu tied to its tab.
  function updateDivinationAddUi() {
    const visible = settings.activeTab === "divination";
    divinationAdd.classList.toggle("visible", visible);

    if (!visible) {
      divinationMenu.close();
    }
  }

  // Keep the Hunter add menu tied to its tab.
  function updateHunterAddUi() {
    const visible = settings.activeTab === "hunter";
    hunterAdd.classList.toggle("visible", visible);

    if (!visible) {
      hunterMenu.close();
    }
  }

  // Show the dig site filter only when enabled on the Archaeology tab.
  function updateArchFilterUi() {
    if (!archFilters) return;

    archFilters.classList.toggle(
      "visible",
      settings.activeTab === "archaeology" && settings.showArchFilter,
    );
  }

  // Apply skill visibility and reconcile the active tab with the visible choices.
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
      settings.activeTab === "all" && enabledSkills.length === 1
        ? enabledSkills[0]
        : settings.activeTab !== "all" && !isTabVisible(settings.activeTab)
          ? enabledSkills.length === 1
            ? enabledSkills[0]
            : "all"
          : settings.activeTab;

    if (nextActiveTab !== settings.activeTab) {
      updateSetting("activeTab", nextActiveTab);

      document.querySelectorAll<HTMLElement>(".skill-tab").forEach((tab) => {
        tab.classList.toggle("active", tab.dataset.skill === settings.activeTab);
      });
      updateInventionFilterUi();
      updateDivinationAddUi();
      updateHunterAddUi();
      updateArchFilterUi();
      refreshSettings();
    }

    updateSkillTabScrollButtons();
  }

  // Reflect the selected dig site in the Archaeology filter control.
  function updateArchFilterButton() {
    if (!archFilterButton) return;

    const activeFilter = archFilterCycle.find(
      (entry) => entry.filter === filters.archFilter,
    );
    archFilterButton.innerText = `Dig Site: ${activeFilter!.label}`;
  }

  // Reflect the selected material group in the Invention filter control.
  function updateInventionFilterButton() {
    if (!inventionFilterButton) return;

    const activeFilter = inventionFilterCycle.find(
      (entry) => entry.filter === filters.inventionFilter,
    );
    inventionFilterButton.innerText = `Filter: ${activeFilter!.label}`;
  }

  // Refresh the actions available for the active tab and its items.
  function updateTabToolbar(hasItems: boolean) {
    const hasControls =
      (settings.activeTab === "invention" && settings.showInventionFilter) ||
      (settings.activeTab === "archaeology" && settings.showArchFilter) ||
      settings.activeTab === "divination" ||
      settings.activeTab === "hunter";
    const hasSections = settings.activeTab === "invention" ||
      settings.activeTab === "archaeology" ||
      settings.activeTab === "divination" ||
      settings.activeTab === "hunter";

    tabToolbar.hidden = !hasItems && !hasControls;
    tabActions.hidden = !hasItems;
    if (!hasItems) closeTabActionsMenu();
    tabResetCountsButton.disabled = !hasCountsInTab();
    tabActionsTitle.textContent = `${getActiveTabLabel()}:`;
    tabToolbar.classList.toggle("has-sort-title", !hasSections);
    sortTitle.hidden = hasSections;
    sortTitle.textContent = getSortedGroupLabel();
  }

  // Resolve the selected skill's label for tab actions.
  function getActiveTabLabel() {
    if (settings.activeTab === "all") return "All Items";
    if (settings.activeTab === "seren") return "Spirits Rewards";

    return titleCase(settings.activeTab);
  }

  // Choose the group heading for the active sort mode.
  function getSortedGroupLabel() {
    if (settings.sortMode === "recent") return "Recent";
    if (settings.sortMode === "alpha") return "A-Z";
    return "Count";
  }

  // Measure one tab step in pixels, using the default when layout is unavailable.
  function getSkillTabScrollStep() {
    const tab = skillTabs.querySelector(".skill-tab") as HTMLElement | null;
    if (!tab) return 28;

    const styles = getComputedStyle(skillTabs);
    const gap = parseFloat(styles.columnGap) || 0;

    return tab.getBoundingClientRect().width + gap;
  }

  // Update the scroll controls to reflect overflow and the current scroll position.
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

      updateSetting("activeTab", (target.dataset.skill as SkillType) || "all");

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
      refreshSettings();
      render();
    });
  });

  // Save the next sort mode and redraw the active list.
  function cycleSortMode() {
    const next = settings.sortMode === "recent" ? "alpha" : settings.sortMode === "alpha" ? "count" : "recent";
    updateSetting("sortMode", next);

    render();
  }

  // Delete matching tracker records including goals. The All tab clears every item.
  function clearTab() {
    const data = getSaveData();
    editor.clearDrafts();

    if (settings.activeTab === "all") {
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

  // Check whether clearing the active tab would remove any records.
  function hasItemsInTab() {
    const items = Object.values(getSaveData().items);

    return items.some(isItemInActiveTab);
  }

  // Check whether any count in the active tab would change on reset.
  function hasCountsInTab() {
    return Object.values(getSaveData().items).some(
      (item) => item.count !== 0 && isItemInActiveTab(item),
    );
  }

  // Zero counts in the active tab while retaining items and goals.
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

  // Toggle the actions for a populated tab and enable reset only for nonzero counts.
  function toggleTabActionsMenu() {
    if (!hasItemsInTab()) return;

    tabActionsMenu.hidden = !tabActionsMenu.hidden;
    tabResetButton.setAttribute("aria-expanded", String(!tabActionsMenu.hidden));
    tabResetCountsButton.disabled = !hasCountsInTab();
  }

  // Hide the actions menu and mark its trigger as collapsed.
  function closeTabActionsMenu() {
    tabActionsMenu.hidden = true;
    tabResetButton.setAttribute("aria-expanded", "false");
  }

  tabsToggleButton?.addEventListener("click", function () {
    tabsCollapsed = !tabsCollapsed;
    updateTabsCollapsedUi();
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

  // Apply the saved tab, filters, menus and scroll state at startup.
  function initialize() {
    document.querySelectorAll(".skill-tab").forEach((btn) => {
      btn.classList.remove("active");
    });

    const savedTabButton = document.querySelector(
      `.skill-tab[data-skill="${settings.activeTab}"]`,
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
    updateTabsCollapsedUi();
    updateSkillTabScrollButtons();
  }

  // Close the old editor and reconcile tab controls with restored settings.
  function restoreSelection() {
    editor.close();
    updateInventionFilterUi();
    updateDivinationAddUi();
    updateHunterAddUi();
    updateArchFilterUi();
    updateSkillTabs();
    inventionMenu.update();
    divinationMenu.update();
    hunterMenu.update();
  }

  return {
    initialize, render, restoreSelection,
    updateSkillTabs, updateInventionFilterUi, updateArchFilterUi,
  };
}
