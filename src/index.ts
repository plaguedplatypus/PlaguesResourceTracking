import { settings, applySavedSettings } from "./trackerSettings";
import { createItemList, isItemInActiveTab, filters, type InventionFilter, type ArchFilter } from "./ui/itemList";
import { createManualMenu } from "./ui/manualItemMenu";
import { titleCase } from "./ui/itemLabels";
import * as a1lib from "alt1/base";
import { processInventionMaterials } from "./invention/InventionParser";

import { getUpdateId, parseSkillMessage } from "./tracking/SkillTracker";
import { isIgnoredMessage } from "./tracking/trackerMessages";
import { getChatTime, hasSeenMessage, markSeenMessage, rememberGain } from "./tracking/processedMessages";
import { type SessionGain, clearSession, getActivityExport, getHistoryDays, getLastCompletedGain, hasSession, hasSessionData, importActivity, recordSession, setHistoryDays, } from "./session/sessionTracker";
import { exportSessionCsv } from "./session/csvExport";

import { trackerVersion } from "./updates/updateNotes";
import { showPatchNotes, } from "./updates/patchNotes";
import ChatReader, { ChatPosition } from "./chat/ChatReader";
import { createArtifactReader } from "./dialog/artifactCapture";
import { processMessages } from "./chatPoll";
import { createSettingsWindow } from "./ui/Settings";
import { getSaveData, normalizeProgressColor, normalizeSaveData, normalizeTrackerSize, saveData, saveSetting, type CountPosition, type InternalSkillType, type ItemDisplay, type ItemUpdate, type SaveData, type SkillType, type TrackableSkill, } from "./trackerData";

import "./ui/style.css";

const messageDurationMs = 5000;

const appColor = a1lib.mixColor(67, 188, 188);
const tabsToggleButton = document.querySelector(".tabs-toggle",) as HTMLElement | null;

const skillTabs = document.querySelector(".skill-tabs") as HTMLElement;
const skillScrollLeft = document.querySelector(".skill-scroll-left",) as HTMLButtonElement;
const skillScrollRight = document.querySelector(".skill-scroll-right",) as HTMLButtonElement;

const timestampRegex = /\[\d{2}:\d{2}:\d{2}\]/g;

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
const reader = new ChatReader();
let pendingChatOutline: ChatPosition["mainbox"] | null = null;
let chatFontState: "waiting" | "ready" = "waiting";
let activeChatFontName: string | null = null;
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

const artifactReader = createArtifactReader();
const inventionMenu = createManualMenu("invention", () => render());
const divinationMenu = createManualMenu("divination", () => render());
const hunterMenu = createManualMenu("hunter", () => render());
const { editor, render } = createItemList(tracker, updateTabToolbar, showMessage, skill => {
  if (skill === "invention") inventionMenu.update();
  if (skill === "divination") divinationMenu.update();
  if (skill === "hunter") hunterMenu.update();
});

const settingsWindow = createSettingsWindow({
  getState: () => ({
    chatTypes: reader.pos?.boxes.map((box) => box.type) || [],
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
  selectChat,
  findChat: refreshChatboxes,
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

window.setTimeout(function () {
  if (!window.alt1) {
    render();
    return;
  }

  reader.find();

  const findChat = setInterval(function () {
    if (reader.pos === null) {
      reader.find();
      return;
    }

    clearInterval(findChat);
    settingsWindow.refresh();
    selectSavedChat();
    showSelectedChat(reader.pos);
    chatFontState = "waiting";
    activeChatFontName = null;
    showMessage(getChatFontWaitMessage());
    render();

    const runReaderPoll = (readerName: "chat" | "dialog", read: () => void) => {
      try {
        read();
      } catch (error) {
        console.warn(`${readerName} reader failed`, error);
        if (readerName === "dialog") {
          artifactReader.reset();
          return;
        }
        showMessage("Tracking read failed. Click Find Chat if tracking stopped.");
      }
    };

    setInterval(() => runReaderPoll("chat", readChatbox), 600);

    // Keep both readers at 600 ms, but avoid blocking the UI by running
    // their synchronous OCR captures in the same interval callback.
    setTimeout(() => {
      runReaderPoll("dialog", readDialogBox);
      setInterval(
        () => runReaderPoll("dialog", readDialogBox),
        600,
      );
    }, 300);
  }, 1000);
}, 50);

if (window.alt1) {
  alt1.identifyAppUrl("./appconfig.json");
} else {
  const appUrl = `alt1://addapp/${new URL("./appconfig.json", document.location.href).href}`;
  showMessage(
    `Alt1 not detected. <a href='${appUrl}'>Add this app to Alt1</a>`,
    true,
  );
}

// Changing boxes restarts OCR while preserving the session and processed gains.
function selectChat(value: string) {
  if (!reader.pos || !reader.pos.boxes[Number(value)]) return;

  if (reader.selectBox(Number(value))) {
    chatFontState = "waiting";
    activeChatFontName = null;
    showMessage(getChatFontWaitMessage());
  }
  showSelectedChat(reader.pos);

  saveSetting("chat", value);
  settingsWindow.refresh();
}

// Fall back to the first box if the saved selection is unavailable.
function resolveSavedChat(pos: ChatPosition, savedChat: string | undefined) {
  const savedIndex = Number(savedChat || "0");
  return pos.boxes[savedIndex] ? savedIndex : 0;
}

// Restore the saved chat selection after discovery.
function selectSavedChat() {
  const pos = reader.pos;
  if (!pos) return;

  const data = getSaveData();
  const index = resolveSavedChat(pos, data.chat);
  reader.selectBox(index);
  data.chat = String(index);
  saveData(data);
  settingsWindow.refresh();
}

function showSelectedChat(pos: ChatPosition) {
  if (!pos || !pos.mainbox) return;
  if (!pos.mainbox.leftfound) {
    pendingChatOutline = pos.mainbox;
    return;
  }

  pendingChatOutline = null;
  if (!alt1.permissionOverlay) return;

  alt1.overLayRect(
    appColor,
    pos.mainbox.rect.x,
    pos.mainbox.rect.y,
    pos.mainbox.rect.width,
    pos.mainbox.rect.height,
    2000,
    3,
  );
}

function readDialogBox() {
  const result = artifactReader.poll();
  if (!result) return;

  incrementItem(result.item, result.quantity, result.source);

  markSeenMessage(result.rawText);
}

// Keep gain order and timestamps while committing both trackers once per poll.
function createPollTransaction() {
  let data: SaveData | null = null;
  const gains: SessionGain[] = [];
  let affectsView = false;
  const highlightedItems = new Set<string>();

  return {
    increment(updates: ItemUpdate[], highlightItem?: string, chatLine?: string) {
      if (updates.length === 0) return;

      data ??= getSaveData();
      const capturedAt = Date.now();
      const chatTime = chatLine ? getChatTime(chatLine, capturedAt) : null;
      if (chatLine && chatTime !== null) {
        // Older saves have the last session gain but no individual message identities.
        data.chatHistory ??= { through: getLastCompletedGain(), recent: [] };
        if (!rememberGain(data.chatHistory, chatLine, chatTime)) return;
      }
      const timestamp = chatTime ?? capturedAt;
      for (const update of updates) {
        const id = getUpdateId(update);
        const previous = data.items[id];
        if (previous && isItemInActiveTab(previous)) affectsView = true;
        applyItemUpdate(data, id, update, timestamp);
        const item = data.items[id];
        if (isItemInActiveTab(item)) affectsView = true;
      }
      gains.push({ updates, timestamp });
      buildHighlightedItems(updates, highlightItem).forEach((item) =>
        highlightedItems.add(item),
      );
    },
    commit() {
      if (!data || !gains.length) return;
      recordSessionSafely(gains);
      saveData(data);
      if (affectsView) render(highlightedItems, data);
    },
  };
}

// Process readable lines once, retaining the time of each original chat gain.
function readChatbox() {
  const messages = reader.read();
  const pos = reader.pos;
  if (
    pendingChatOutline &&
    pos?.mainbox === pendingChatOutline &&
    pos.mainbox.leftfound
  ) {
    showSelectedChat(pos);
  }
  const selectedFontName = reader.selectedFontName;

  if (!selectedFontName) {
    if (chatFontState !== "waiting") {
      chatFontState = "waiting";
      activeChatFontName = null;
      showMessage(getChatFontWaitMessage());
    }
    return;
  }

  if (chatFontState !== "ready" || activeChatFontName !== selectedFontName) {
    chatFontState = "ready";
    activeChatFontName = selectedFontName;
    showMessage(`Tracking ${selectedFontName} chat.`);
  }

  const transaction = createPollTransaction();
  processMessages(messages, {
    hasProcessed: hasSeenMessage,
    processMessage: (message) =>
      processChatLine(message, transaction.increment),
    rememberProcessed: markSeenMessage,
    commitChanges: transaction.commit,
  });
}

function getChatFontWaitMessage(): string {
  return "Waiting for readable 10pt, 12pt, 14pt, or 16pt chat. Change the RuneScape chat font, then click Find Chat.";
}

// Match the cleaned chat line against tracked drops.
function processChatLine(
  chatLine: string,
  increment: (updates: ItemUpdate[], highlightItem: string, chatLine: string) => void,
): boolean {
  const cleanLine = chatLine.replace(timestampRegex, "").trim();
  if (isIgnoredMessage(cleanLine)) return false;

  const result = processInventionMaterials(cleanLine) ??
    parseSkillMessage(cleanLine, { fishingUsePorters: settings.fishingUsePorters });
  if (!result) return false;

  increment(
    result.updates,
    result.updates[result.updates.length - 1].item,
    chatLine,
  );
  return true;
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

function ensureItem(data: SaveData, item: string) {
  if (!data.items[item]) {
    data.items[item] = {
      count: 0,
      goal: null,
    };
  }
}

// Apply one gain to the tracker snapshot shared by this poll.
function applyItemUpdate(
  data: SaveData,
  id: string,
  update: ItemUpdate,
  timestamp: number,
) {
  ensureItem(data, id);

  const trackedItem = data.items[id];
  trackedItem.count += update.amount;
  trackedItem.skill = update.skill;
  trackedItem.lastUpdated = Math.max(trackedItem.lastUpdated ?? 0, timestamp);
  if (update.storageId) {
    trackedItem.displayName = update.item;
  }

  if (update.colorClass) {
    trackedItem.colorClass = update.colorClass;
  }

  if (update.source) {
    trackedItem.source = update.source;
  }
}

// Keep a session failure from preventing the main tracker save.
function recordSessionSafely(gains: SessionGain[]) {
  try {
    recordSession(gains);
  } catch (error) {
    console.warn("Session update failed", error);
  }
}

function buildHighlightedItems(updates: ItemUpdate[], highlightItem?: string) {
  const highlightedItems = new Set(updates.map(getUpdateId));

  if (highlightItem) {
    const highlightedUpdate = updates.find(
      (update) => update.item === highlightItem,
    );
    highlightedItems.add(
      highlightedUpdate ? getUpdateId(highlightedUpdate) : highlightItem,
    );
  }

  return highlightedItems;
}

// Standalone gains use the same commit path as a chat poll.
function incrementItems(updates: ItemUpdate[], highlightItem?: string) {
  const transaction = createPollTransaction();
  transaction.increment(updates, highlightItem);
  transaction.commit();
}

function incrementItem(
  item: string,
  amount: number = 1,
  skill: InternalSkillType = "other",
  colorClass?: string,
  source?: string,
) {
  incrementItems(
    [
      {
        item,
        amount,
        skill,
        colorClass,
        source,
      },
    ],
    item,
  );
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

// Rediscover the current layout without clearing processed chat history.
function refreshChatboxes() {
  if (!window.alt1) return;

  pendingChatOutline = null;
  chatFontState = "waiting";
  activeChatFontName = null;

  const found = reader.find() as ChatPosition | null;

  if (!found || found.boxes.length === 0) {
    showMessage("No chatbox found.");
    return;
  }

  settingsWindow.refresh();
  selectSavedChat();

  showSelectedChat(found);
  showMessage(getChatFontWaitMessage());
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
