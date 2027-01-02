// Render skill-specific groups and tracker rows while preserving the active editor.
import { settings, isItemInActiveTab } from "../trackerSettings";
import { getSaveData, type SaveData, type TrackedItem, type TrackableSkill, type InternalSkillType } from "../trackerData";
import { createItemEditor } from "./itemEditor";
import { escapeAttr, escapeHtml, titleCase } from "./itemLabels";
import { digsiteMaterials, type Digsite, } from "../tracking/materials";
import { digsiteArtifacts } from "../tracking/artifacts";
import { getOptions as getDivinationOptions, } from "../tracking/divination";
import { getOptions as getHunterOptions, groups as hunterGroups, } from "../tracking/hunter";
import type { InventionMaterialFilter } from "../invention/components";

export type InventionFilter = "all" | InventionMaterialFilter;
export type ArchFilter = "all" | Digsite;

export type ItemFilters = { inventionFilter: InventionFilter; archFilter: ArchFilter };

const skillIconIds = new Set<TrackableSkill>([
  "mining",
  "woodcutting",
  "fishing",
  "farming",
  "archaeology",
  "invention",
  "divination",
  "hunter",
  "seren",
  "fire",
]);
const hunterGroupByItem = new Map(
  getHunterOptions().map((option) => [option.item, option.group]),
);
const divinationColorClasses = new Map(
  getDivinationOptions().map((option) => [option.item, option.colorClass]),
);

// Choose the correct All tab icon, including fire spirits.
function getSkillIconHtml(itemData: TrackedItem) {
  if (!settings.showAllTabIcons) return "";

  const skill = itemData.skill;
  const icon =
    skill === "seren" && itemData.source === "Forge/Fire Spirit"
      ? "fire"
      : skill;
  if (!icon || icon === "all" || icon === "other") return "";

  return skillIconIds.has(icon)
    ? `<img class="item-prefix-icon" src="./icons/${icon}.png" alt=""> `
    : "";
}

// Identify damaged artefacts for separate grouping.
function isDamagedArtefact(item: string) {
  return item.toLowerCase().includes("(damaged)");
}

// Connect the tracker list to the toolbar and its editor.
export function createItemList(
  tracker: HTMLElement,
  filters: Readonly<ItemFilters>,
  updateTabToolbar: (hasItems: boolean) => void,
  showMessage: (text: string) => void,
  itemRemoved: (skill?: InternalSkillType) => void,
) {
  const editor = createItemEditor(tracker, render, showMessage, itemRemoved);

  // Resolve the Hunter group used to place an item in the list.
  function getHunterGroup(item: string, data: SaveData) {
    const source = data.items[item].source;
    return hunterGroups.find(({ group }) => group === source)?.group ??
      hunterGroupByItem.get(item.toLowerCase());
  }

  // Rebuild the visible rows and preserve any edits in progress.
  function render(highlightItems?: Set<string>, data = getSaveData()) {
    editor.beforeRender();

    const items = Object.keys(data.items).filter((item) => {
      const itemData = data.items[item];
      return isItemInActiveTab(itemData) && isItemVisible(itemData);
    });

    updateTabToolbar(items.length > 0);

    tracker.innerHTML = "";

    if (settings.activeTab === "mining") {
      renderMiningNotice();
    }

    if (settings.activeTab === "farming") {
      renderFarmingNotice();
    }

    if (settings.activeTab === "divination") {
      tracker.insertAdjacentHTML(
        "beforeend",
        `<div class="skill-tracking-notice" title="Keep the stack visible below 100K. Other Divination items require manual updates.">Auto-tracks Incandescent energy below 100K.</div>`,
      );
    }

    if (settings.activeTab === "hunter") {
      renderManualTrackingNotice();
    }

    if (items.length === 0) {
      tracker.insertAdjacentHTML(
        "beforeend",
        `<div class="empty">No tracked items yet...</div>`,
      );
      editor.restoreDrafts();
      return;
    }

    if (settings.activeTab === "all") {
      renderAllTab(items, data, highlightItems);
      editor.restoreDrafts();
      return;
    }

    if (settings.activeTab === "archaeology") {
      const materials = items.filter(function (item) {
        return !isDamagedArtefact(item) && matchesArchFilter(item);
      });

      const artefacts = settings.showArchArtefacts
        ? items.filter(function (item) {
          return isDamagedArtefact(item) && matchesArchFilter(item);
        })
        : [];

      if (materials.length > 0) {
        renderItemGroup("Materials", materials, data, highlightItems);
      }

      if (artefacts.length > 0) {
        renderItemGroup("Artefacts", artefacts, data, highlightItems);
      }

      editor.restoreDrafts();
      return;
    }

    if (settings.activeTab === "invention") {
      if (filters.inventionFilter === "all" || !settings.showInventionFilter) {
        renderGoalFirst(items, data, highlightItems);

        editor.restoreDrafts();
        return;
      }

      const filtered = items.filter((item) => {
        const source = data.items[item].source;
        return filters.inventionFilter === "common"
          ? source === "invention" || !source
          : source === `${filters.inventionFilter}-components`;
      });

      renderItemGroup(
        `${titleCase(filters.inventionFilter)} Components`,
        filtered,
        data,
        highlightItems,
      );

      editor.restoreDrafts();
      return;
    }

    if (settings.activeTab === "divination") {
      const chronicles = items.filter(
        (item) =>
          data.items[item].source === "chronicles" ||
          item.toLowerCase().includes("chronicle"),
      );
      const chronicleItems = new Set(chronicles);
      const energy = items.filter((item) => !chronicleItems.has(item));

      renderItemGroup("Energy", energy, data, highlightItems);
      renderItemGroup("Chronicles", chronicles, data, highlightItems);

      editor.restoreDrafts();
      return;
    }

    if (settings.activeTab === "hunter") {
      for (const { group, label } of hunterGroups) {
        const groupItems = items.filter(
          (item) => getHunterGroup(item, data) === group,
        );

        renderItemGroup(label, groupItems, data, highlightItems);
      }

      const uncategorized = items.filter(
        (item) => !getHunterGroup(item, data),
      );
      renderItemGroup("Other", uncategorized, data, highlightItems);

      editor.restoreDrafts();
      return;
    }

    renderGoalSortedTab(items, data, highlightItems);
    editor.restoreDrafts();
  }

  // Explain the limits of automatic Mining tracking.
  function renderMiningNotice() {
    tracker.insertAdjacentHTML(
      "beforeend",
      `<div class="skill-tracking-notice" title="Porters and similar chat messages can be tracked.">Tracking requires bank-teleport chat messages.</div>`,
    );
  }

  // Explain the limits of automatic Farming tracking.
  function renderFarmingNotice() {
    tracker.insertAdjacentHTML(
      "beforeend",
      `<div class="skill-tracking-notice" title="Porters, Farming cape procs, and similar chat messages can be tracked.">Tracking requires bank-teleport chat messages.</div>`,
    );
  }

  // Flag skills whose counts require manual updates.
  function renderManualTrackingNotice() {
    tracker.insertAdjacentHTML(
      "beforeend",
      `<div class="skill-tracking-notice" title="Counts must be updated manually.">Manual Tracking Only.</div>`,
    );
  }

  // Include the optional Unknown section in the combined view.
  function renderAllTab(
    items: string[],
    data: SaveData,
    highlightItems?: Set<string>,
  ) {
    renderGoalSortedTab(items, data, highlightItems, true);
  }
  // Keep unknown items with goals in the main list even when Unknown is hidden.
  function renderGoalSortedTab(
    items: string[],
    data: SaveData,
    highlightItems?: Set<string>,
    includeUnknown = false,
  ) {
    const mainItems = includeUnknown
      ? items.filter((item) =>
        data.items[item].goal !== null ||
        (data.items[item].skill || "other") !== "other",
      )
      : items;
    renderGoalFirst(mainItems, data, highlightItems);

    if (includeUnknown && !settings.hideUnknownSection) {
      const unknownItems = items.filter((item) =>
        data.items[item].goal === null &&
        (data.items[item].skill || "other") === "other",
      );
      renderItemGroup("Unknown", unknownItems, data, highlightItems);
    }
  }

  // Add a heading and goal-first rows only for a nonempty group.
  function renderItemGroup(
    label: string,
    items: string[],
    data: SaveData,
    highlightItems?: Set<string>,
  ) {
    if (items.length === 0) return;

    const header = document.createElement("div");
    header.className = "group-header";
    header.innerText = label;
    tracker.appendChild(header);

    renderGoalFirst(items, data, highlightItems);
  }

  // Sort goal items and remaining items separately so goals always come first.
  function renderGoalFirst(
    items: string[],
    data: SaveData,
    highlightItems?: Set<string>,
  ) {
    const goalItems = items.filter((item) => data.items[item].goal !== null);
    const otherItems = items.filter((item) => data.items[item].goal === null);

    sortItems(goalItems, data);
    sortItems(otherItems, data);

    for (const item of [...goalItems, ...otherItems]) {
      renderItemRow(item, data.items[item], highlightItems);
    }
  }

  // Build a tracker row and initialize live values for the open editor.
  function renderItemRow(
    item: string,
    itemData: TrackedItem,
    highlightItems?: Set<string>,
  ) {
    const row = document.createElement("div");
    const settingsOpen = editor.isOpen(item);
    const hasGoal = itemData.goal != null && itemData.goal > 0;
    const countEditing = settingsOpen && editor.editingCount(item);
    row.className = [
      "item-row",
      settingsOpen ? "settings-open" : "",
      hasGoal ? "has-goal" : "",
    ].filter(Boolean).join(" ");
    row.dataset.item = item;

    let goalHtml = "";
    let goalTooltip = "";

    if (itemData.goal) {
      const goalReached = itemData.count >= itemData.goal;
      const overage = itemData.count - itemData.goal;
      const overageText = overage > 0 ? ` (+${overage.toLocaleString()})` : "";

      const remaining = Math.max(itemData.goal - itemData.count, 0);

      goalTooltip = goalReached
        ? `Goal reached. ${overage > 0 ? `${overage.toLocaleString()} over goal.` : "Exactly at goal."}`
        : `${remaining.toLocaleString()} remaining to goal.`;

      if (goalReached) {
        goalHtml = `
			<div class="goal-complete" title="${escapeAttr(goalTooltip)}">★ Goal Reached!${overageText}</div>
		`;
      } else {
        const progress = Math.min((itemData.count / itemData.goal) * 100, 100);
        const current = itemData.count.toLocaleString();
        const goal = itemData.goal.toLocaleString();

        goalHtml = `
		<div class="goal-row" title="${escapeAttr(goalTooltip)}">
				<div class="progress-bar">
					<div class="progress-track">
						<div class="progress-fill" style="width:${progress}%"></div>
					</div>
			<span class="goal-text">${current} / ${goal} (${progress.toFixed(1)}%)</span>
				</div>
			</div>
		`;
      }
    }

    const displayPrefixHtml = getSkillIconHtml(itemData);
    const colorClass = itemData.colorClass ||
      (itemData.skill === "divination"
        ? divinationColorClasses.get(item.toLowerCase())
        : "");
    const displayName = titleCase(
      getItemName(
        itemData.displayName || item,
        itemData.skill,
        settings.shortInventionNames,
      ),
    );
    const fullName = titleCase(itemData.displayName || item);
    const goalValue = editor.goalValue(item, itemData.goal);
    const countHtml = countEditing
      ? `<input class="item-count-input"
                type="number"
                min="0"
                step="1"
                value="${itemData.count}"
                aria-label="Count for ${escapeAttr(displayName)}">
         <button class="save-count count-edit-button icon-btn" type="button" title="Save Count" aria-label="Save Count">✓</button>`
      : `<span>${itemData.count.toLocaleString()}</span>
         ${settingsOpen
          ? `<button class="edit-count count-edit-button icon-btn" type="button" title="Edit Count" aria-label="Edit Count">✎</button>`
          : ""}`;
    let statsHtml = "";

    if (settingsOpen) {
      statsHtml = `
		<div class="item-stats">
			<span title="Based on time spent gathering this item during the current session">Current Per/Hr: <strong class="item-rate"></strong></span>
			${hasGoal ? '<span title="Estimated time gathering this item to reach the goal (hours:minutes:seconds)">Goal ETA: <strong class="goal-eta"></strong></span>' : ""}
			<div class="item-prices">
				<span>Price: <strong></strong></span>
				<span>Total Value: <strong></strong></span>
			</div>
		</div>
	`;
    }

    row.innerHTML = `
		<div class="item-main-row"
			 role="button"
			 tabindex="0"
			 aria-expanded="${settingsOpen}"
			 aria-label="Edit ${escapeAttr(displayName)}"
			 title="${escapeAttr(fullName)}">
			<div class="item-text">
				<strong class="${escapeAttr(colorClass || "")}">
					${displayPrefixHtml}${escapeHtml(displayName)}
				</strong>
			</div>

			<div class="item-count">
				${countHtml}
			</div>
		</div>

		${goalHtml}

		${settingsOpen ? `
		<div class="item-settings-panel">
			<input type="number"
				   id="goal-${escapeAttr(item)}"
				   placeholder="Goal"
				   value="${escapeAttr(goalValue)}">

			<button class="clear-goal icon-btn" title="Clear Goal">
				<img src="./icons/clear-goal.png" alt="Clear Goal">
			</button>

			<button class="save-goal icon-btn" title="Set Goal">
				<img src="./icons/save-goal.png" alt="Set Goal">
			</button>

			<button class="reset-item icon-btn" title="Reset Count">
				<img src="./icons/reset-count.png" alt="Reset Count">
			</button>

			<button class="delete-item icon-btn" title="Delete Item">
				<img src="./icons/delete-item.png" alt="Delete Item">
			</button>
		</div>
		` : ""}

		${statsHtml}
	`;

    if (highlightItems?.has(item)) {
      row.classList.add("highlight");
    }

    tracker.appendChild(row);
    if (settingsOpen) {
      editor.showItemRate(row, item, itemData);
    }
  }

  // Sort the supplied keys in place using the current tracker order.
  function sortItems(items: string[], data: SaveData) {
    if (settings.sortMode === "recent") {
      items.sort(
        (a, b) =>
          (data.items[b].lastUpdated || 0) - (data.items[a].lastUpdated || 0),
      );
      return;
    }

    if (settings.sortMode === "count") {
      items.sort((a, b) => data.items[b].count - data.items[a].count);
      return;
    }

    items.sort((a, b) =>
      (data.items[a].displayName || a).localeCompare(
        data.items[b].displayName || b,
      ),
    );
  }

  // Apply skill visibility preferences, including the separate spirit settings.
  function isItemVisible(itemData: TrackedItem) {
    const skill = itemData.skill;
    if (!skill || skill === "all" || skill === "other") return true;
    if (skill === "seren") {
      return itemData.source === "Forge/Fire Spirit"
        ? settings.visibleSkills.fire
        : settings.visibleSkills.seren;
    }
    return settings.visibleSkills[skill];
  }

  // Normalize item names for comparison with the Archaeology catalog.
  function normalizeArchItemName(value: string) {
    return value.trim().toLowerCase();
  }

  // Match materials and damaged artefacts against the current dig site filter.
  function matchesArchFilter(item: string) {
    if (filters.archFilter === "all" || !settings.showArchFilter) return true;

    const normalizedItem = normalizeArchItemName(item);
    if (isDamagedArtefact(item)) {
      const artifact = normalizedItem.replace(/\s*\(damaged\)\s*$/, "");
      return digsiteArtifacts[filters.archFilter].some((prefix) => {
        const normalizedPrefix = normalizeArchItemName(prefix);
        return artifact === normalizedPrefix ||
          artifact.startsWith(`${normalizedPrefix} `);
      });
    }

    return digsiteMaterials[filters.archFilter].some(
      (material) => normalizeArchItemName(material) === normalizedItem,
    );
  }

  // Resolve the item's display name independently of its saved key.
  function getItemName(
    itemName: string,
    skill: InternalSkillType | undefined,
    useShortInventionNames: boolean,
  ) {
    if (!useShortInventionNames || skill !== "invention") return itemName;

    return itemName.replace(/\s+(?:components|parts)$/i, "");
  }

  return { editor, render };
}
