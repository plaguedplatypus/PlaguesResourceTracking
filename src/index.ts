import { getCachedPrice, getPrice } from "./pricing/gePrices";
import { goalSeconds } from "./session/rates";
import * as a1lib from "alt1/base";
import { processInventionMaterials } from "./invention/InventionParser";
import { getInventionOption, type InventionOption, } from "./invention/components";
import { digsiteMaterials, type Digsite, } from "./tracking/materials";
import { digsiteArtifacts } from "./tracking/artifacts";
import { getOptions as getDivinationOptions, } from "./tracking/divination";
import { getOptions as getHunterOptions, groups as hunterGroups, } from "./tracking/hunter";
import { getUpdateId, parseSkillMessage } from "./tracking/SkillTracker";
import { isIgnoredMessage } from "./tracking/trackerMessages";
import { getChatTime, hasSeenMessage, markSeenMessage, rememberGain } from "./tracking/processedMessages";
import { type SessionGain, clearSession, getActivityExport, getCurrentItemRate, getHistoryDays, getLastCompletedGain, hasSession, hasSessionData, importActivity, recordSession, setHistoryDays, } from "./session/sessionTracker";
import { exportSessionCsv } from "./session/csvExport";
import { formatElapsed, formatGp, formatPerHour } from "./session/formatting";
import { trackerVersion } from "./updates/updateNotes";
import { showPatchNotes, } from "./updates/patchNotes";
import ChatReader, { ChatPosition } from "./chat/ChatReader";
import { createArtifactReader } from "./dialog/artifactCapture";
import { processMessages } from "./chatPoll";
import { createSettingsWindow } from "./ui/Settings";
import { getSaveData, normalizeProgressColor, normalizeSaveData, normalizeSkillSelection, normalizeTrackerSize, progressColorDefault, saveData, saveSetting, trackerSizeDefault, type CountPosition, type InternalSkillType, type ItemDisplay, type ItemUpdate, type SaveData, type SkillSelection, type SkillType, type SortMode, type TrackableSkill, type TrackedItem, } from "./trackerData";

import "./ui/style.css";

type GoalDraft = {
  item: string;
  value: string;
  focused: boolean;
};

type CountDraft = {
  item: string;
  value: string;
  focused: boolean;
};

type InventionFilter = "all" | "ancient" | "rare" | "uncommon" | "common";
type ArchFilter = "all" | Digsite;
const messageDurationMs = 5000;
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
const inventionAddButton = document.querySelector(".invention-add-button",) as HTMLButtonElement;
const inventionAddMenu = document.querySelector(".invention-add-menu",) as HTMLElement;
const divinationAdd = document.querySelector(".divination-add",) as HTMLElement;
const divinationAddButton = document.querySelector(".divination-add-button",) as HTMLButtonElement;
const divinationAddMenu = document.querySelector(".divination-add-menu",) as HTMLElement;
const hunterAdd = document.querySelector(".hunter-add",) as HTMLElement;
const hunterAddButton = document.querySelector(".hunter-add-button",) as HTMLButtonElement;
const hunterAddMenu = document.querySelector(".hunter-add-menu",) as HTMLElement;
const archFilters = document.querySelector(".archaeology-filters",) as HTMLElement;
const archFilterButton = document.querySelector(".archaeology-filter-cycle",) as HTMLElement;

const savedData = getSaveData();

let inventionFilter: InventionFilter = "all";
let archFilter: ArchFilter = "all";
let inventionAddMenuOpen = false;
let divinationAddMenuOpen = false;
let hunterAddMenuOpen = false;
let activeSkillTab: SkillType = "all";
let sortMode: SortMode = "recent";
let fishingUsePorters = true;
let shortInventionNames = false;
let countPosition: CountPosition = "right";
let itemDisplay: ItemDisplay = "card";
let showAllTabIcons = true;
let showGoalProgress = true;
let progressColor = progressColorDefault;
let showInventionFilter = true;
let showArchFilter = true;
let showArchArtefacts = true;
let visibleSkills: SkillSelection;
let hideUnknownSection = true;
let trackerSize = trackerSizeDefault;
let openSettingsItem: string | null = null;
let itemRateTimer: number | undefined;
let goalDraft: GoalDraft | null = null;
let countEditItem: string | null = null;
let countDraft: CountDraft | null = null;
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

const savedActiveTab = savedData.activeTab as string | undefined;
activeSkillTab =
  savedActiveTab === "other"
    ? "all"
    : ((savedData.activeTab || "all") as SkillType);
applySavedSettings(savedData);
sortMode = savedData.sortMode || "recent";

const artifactReader = createArtifactReader();

const settingsWindow = createSettingsWindow({
  getState: () => ({
    chatTypes: reader.pos?.boxes.map((box) => box.type) || [],
    selectedChat: getSaveData().chat || "0",
    fishingUsePorters,
    shortInventionNames,
    countPosition,
    itemDisplay,
    showAllTabIcons,
    showGoalProgress,
    progressColor,
    showInventionFilter,
    showArchFilter,
    showArchArtefacts,
    trackedSkills: visibleSkills,
    hideUnknownSection,
    trackerSize,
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
    parseSkillMessage(cleanLine, { fishingUsePorters });
  if (!result) return false;

  increment(
    result.updates,
    result.updates[result.updates.length - 1].item,
    chatLine,
  );
  return true;
}

function getSkillIconHtml(itemData: TrackedItem) {
  if (!showAllTabIcons) return "";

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

function isDamagedArtefact(item: string) {
  return item.toLowerCase().includes("(damaged)");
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

function applySavedSettings(data: SaveData) {
  fishingUsePorters = data.fishingUsePorters ?? true;
  shortInventionNames = data.shortInventionNames ?? false;
  countPosition = data.countPosition === "left" ? "left" : "right";
  itemDisplay = data.itemDisplay === "list" ? "list" : "card";
  showAllTabIcons = data.showAllTabIcons ?? true;
  showGoalProgress = data.showGoalProgress ?? true;
  progressColor = normalizeProgressColor(data.progressColor);
  showInventionFilter = data.showInventionFilter ?? true;
  showArchFilter = data.showArchFilter ?? true;
  showArchArtefacts = data.showArchArtefacts ?? true;
  visibleSkills = normalizeSkillSelection(data.visibleSkills);
  hideUnknownSection = data.hideUnknownSection ?? true;
  trackerSize = data.trackerSize ?? trackerSizeDefault;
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

function captureGoalDraft() {
  if (!openSettingsItem) {
    goalDraft = null;
    return;
  }

  const input = document.getElementById(
    `goal-${openSettingsItem}`,
  ) as HTMLInputElement | null;
  if (!input) return;

  goalDraft = {
    item: openSettingsItem,
    value: input.value,
    focused: document.activeElement === input,
  };
}

function restoreGoalDraft() {
  if (!goalDraft || goalDraft.item !== openSettingsItem) return;

  const input = document.getElementById(
    `goal-${goalDraft.item}`,
  ) as HTMLInputElement | null;
  if (!input) {
    goalDraft = null;
    return;
  }

  input.value = goalDraft.value;
  if (goalDraft.focused) input.focus();
}

function captureCountDraft() {
  if (!countEditItem) {
    countDraft = null;
    return;
  }

  const input = tracker.querySelector<HTMLInputElement>(".item-count-input");
  if (!input) return;

  countDraft = {
    item: countEditItem,
    value: input.value,
    focused: document.activeElement === input,
  };
}

function restoreCountDraft() {
  if (!countDraft || countDraft.item !== countEditItem) return;

  const input = tracker.querySelector<HTMLInputElement>(".item-count-input");
  if (!input) {
    countEditItem = null;
    countDraft = null;
    return;
  }

  input.value = countDraft.value;
  if (countDraft.focused) {
    input.focus();
    input.select();
  }
}

function restoreDrafts() {
  restoreGoalDraft();
  restoreCountDraft();
}

function getHunterGroup(item: string, data: SaveData) {
  const source = data.items[item].source;
  return hunterGroups.find(({ group }) => group === source)?.group ??
    hunterGroupByItem.get(item.toLowerCase());
}

// Rebuild the visible rows and preserve any edits in progress.
function render(highlightItems?: Set<string>, data = getSaveData()) {
  captureGoalDraft();
  captureCountDraft();

  const items = Object.keys(data.items).filter((item) => {
    const itemData = data.items[item];
    return isItemInActiveTab(itemData) && isItemVisible(itemData);
  });

  updateTabToolbar(items.length > 0);

  window.clearInterval(itemRateTimer);
  itemRateTimer = undefined;
  tracker.innerHTML = "";

  if (activeSkillTab === "mining") {
    renderMiningNotice();
  }

  if (activeSkillTab === "farming") {
    renderFarmingNotice();
  }

  if (activeSkillTab === "divination" || activeSkillTab === "hunter") {
    renderManualTrackingNotice();
  }

  if (items.length === 0) {
    tracker.insertAdjacentHTML(
      "beforeend",
      `<div class="empty">No tracked items yet...</div>`,
    );
    restoreDrafts();
    return;
  }

  if (activeSkillTab === "all") {
    renderAllTab(items, data, highlightItems);
    restoreDrafts();
    return;
  }

  if (activeSkillTab === "archaeology") {
    const materials = items.filter(function (item) {
      return !isDamagedArtefact(item) && matchesArchFilter(item);
    });

    const artefacts = showArchArtefacts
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

    restoreDrafts();
    return;
  }

  if (activeSkillTab === "invention") {
    if (inventionFilter === "all" || !showInventionFilter) {
      renderGoalFirst(items, data, highlightItems);

      restoreDrafts();
      return;
    }

    const filtered = items.filter((item) => {
      const source = data.items[item].source;
      return inventionFilter === "common"
        ? source === "invention" || !source
        : source === `${inventionFilter}-components`;
    });

    renderItemGroup(
      `${titleCase(inventionFilter)} Components`,
      filtered,
      data,
      highlightItems,
    );

    restoreDrafts();
    return;
  }

  if (activeSkillTab === "divination") {
    const chronicles = items.filter(
      (item) =>
        data.items[item].source === "chronicles" ||
        item.toLowerCase().includes("chronicle"),
    );
    const chronicleItems = new Set(chronicles);
    const energy = items.filter((item) => !chronicleItems.has(item));

    renderItemGroup("Energy", energy, data, highlightItems);
    renderItemGroup("Chronicles", chronicles, data, highlightItems);

    restoreDrafts();
    return;
  }

  if (activeSkillTab === "hunter") {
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

    restoreDrafts();
    return;
  }

  renderGoalSortedTab(items, data, highlightItems);
  restoreDrafts();
}

function renderMiningNotice() {
  tracker.insertAdjacentHTML(
    "beforeend",
    `<div class="skill-tracking-notice" title="Porters and similar chat messages can be tracked.">Tracking requires bank-teleport chat messages.</div>`,
  );
}

function renderFarmingNotice() {
  tracker.insertAdjacentHTML(
    "beforeend",
    `<div class="skill-tracking-notice" title="Porters, Farming cape procs, and similar chat messages can be tracked.">Tracking requires bank-teleport chat messages.</div>`,
  );
}

function renderManualTrackingNotice() {
  tracker.insertAdjacentHTML(
    "beforeend",
    `<div class="skill-tracking-notice" title="Counts must be updated manually.">Manual Tracking Only.</div>`,
  );
}

function updateTabsCollapsedUi() {
  document.body.classList.toggle("tabs-collapsed", tabsCollapsed);

  if (!tabsToggleButton) return;

  tabsToggleButton.innerText = tabsCollapsed ? "+" : "−";
  tabsToggleButton.title = tabsCollapsed ? "Exit Compact Mode" : "Compact Mode";
}

function renderAllTab(
  items: string[],
  data: SaveData,
  highlightItems?: Set<string>,
) {
  renderGoalSortedTab(items, data, highlightItems, true);
}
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

  if (includeUnknown && !hideUnknownSection) {
    const unknownItems = items.filter((item) =>
      data.items[item].goal === null &&
      (data.items[item].skill || "other") === "other",
    );
    renderItemGroup("Unknown", unknownItems, data, highlightItems);
  }
}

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

// Refresh only the open editor's live values so typing and focus are unaffected.
function showItemRate(row: HTMLElement, item: string, itemData: TrackedItem) {
  const rateLabel = row.querySelector<HTMLElement>(".item-rate")!;
  const etaLabel = row.querySelector<HTMLElement>(".goal-eta");
  const remaining = (itemData.goal ?? 0) - itemData.count;
  const priceName = itemData.displayName || item;
  let loadingPrice = false;
  let shownPrice = getCachedPrice(priceName);
  showItemPrice(row, itemData, shownPrice);

  function refresh() {
    const price = getCachedPrice(priceName);
    if (price !== shownPrice) {
      shownPrice = price;
      showItemPrice(row, itemData, price);
    }
    if (price === undefined && !loadingPrice) {
      loadingPrice = true;
      void getPrice(priceName).then(value => {
        loadingPrice = false;
        if (!row.isConnected) return;
        shownPrice = value;
        showItemPrice(row, itemData, value);
      });
    }
    const rate = getCurrentItemRate(item);
    const rateText = rate === null ? "—" : formatPerHour(rate);
    if (rateLabel.textContent !== rateText) rateLabel.textContent = rateText;
    if (!etaLabel) return;

    let eta = "—";
    if (remaining <= 0) {
      eta = "Reached";
    } else if (rate !== null) {
      const seconds = goalSeconds(remaining, rate);
      eta = formatElapsed(seconds * 1000);
    }
    if (etaLabel.textContent !== eta) etaLabel.textContent = eta;
  }

  refresh();
  itemRateTimer = window.setInterval(refresh, 1000);
}

// Fill both price fields on initial render and when a pending lookup completes.
function showItemPrice(row: HTMLElement, item: TrackedItem, price: number | null | undefined) {
  const [unit, total] = row.querySelectorAll<HTMLElement>(".item-prices strong");
  unit.textContent = typeof price === "number" ? formatGp(price) : "—";
  total.textContent = typeof price === "number" ? formatGp(item.count * price) : "—";
}

// Build a tracker row and initialize live values for the open editor.
function renderItemRow(
  item: string,
  itemData: TrackedItem,
  highlightItems?: Set<string>,
) {
  const row = document.createElement("div");
  const settingsOpen = openSettingsItem === item;
  const hasGoal = itemData.goal != null && itemData.goal > 0;
  const countEditing = settingsOpen && countEditItem === item;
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
      shortInventionNames,
    ),
  );
  const fullName = titleCase(itemData.displayName || item);
  const goalValue = goalDraft?.item === item
    ? goalDraft.value
    : itemData.goal?.toString() || "";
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
    showItemRate(row, item, itemData);
  }
}

function sortItems(items: string[], data: SaveData) {
  if (sortMode === "recent") {
    items.sort(
      (a, b) =>
        (data.items[b].lastUpdated || 0) - (data.items[a].lastUpdated || 0),
    );
    return;
  }

  if (sortMode === "count") {
    items.sort((a, b) => data.items[b].count - data.items[a].count);
    return;
  }

  items.sort((a, b) =>
    (data.items[a].displayName || a).localeCompare(
      data.items[b].displayName || b,
    ),
  );
}

function togglePorters() {
  fishingUsePorters = !fishingUsePorters;
  saveSetting("fishingUsePorters", fishingUsePorters);

  settingsWindow.refresh();
  render();
}

function toggleShortNames() {
  shortInventionNames = !shortInventionNames;
  saveSetting("shortInventionNames", shortInventionNames);

  settingsWindow.refresh();
  render();
}

function updateCountPositionUi() {
  document.body.classList.toggle("counts-left", countPosition === "left");
}

function updateItemDisplayUi() {
  document.body.classList.toggle("item-display-list", itemDisplay === "list");
}

function isItemVisible(itemData: TrackedItem) {
  const skill = itemData.skill;
  if (!skill || skill === "all" || skill === "other") return true;
  if (skill === "seren") {
    return itemData.source === "Forge/Fire Spirit"
      ? visibleSkills.fire
      : visibleSkills.seren;
  }
  return visibleSkills[skill];
}

function isItemInActiveTab(itemData: TrackedItem) {
  return activeSkillTab === "all" ||
    (itemData.skill || "other") === activeSkillTab;
}

function isTabVisible(skill: Exclude<SkillType, "all">) {
  return skill === "seren"
    ? visibleSkills.seren || visibleSkills.fire
    : visibleSkills[skill];
}

function setCountPosition(position: CountPosition) {
  if (countPosition === position) return;
  countPosition = position;
  saveSetting("countPosition", countPosition);

  updateCountPositionUi();
  settingsWindow.refresh();
}

function setItemDisplay(display: ItemDisplay) {
  if (itemDisplay === display) return;
  itemDisplay = display;
  saveSetting("itemDisplay", itemDisplay);

  updateItemDisplayUi();
  settingsWindow.refresh();
}

function toggleAllIcons() {
  showAllTabIcons = !showAllTabIcons;
  saveSetting("showAllTabIcons", showAllTabIcons);

  settingsWindow.refresh();
  render();
}

function toggleGoalProgress() {
  showGoalProgress = !showGoalProgress;
  saveSetting("showGoalProgress", showGoalProgress);

  updateGoalDisplayUi();
  settingsWindow.refresh();
}

function setProgressColor(value: string, persist: boolean) {
  progressColor = normalizeProgressColor(value);
  updateGoalDisplayUi();

  if (persist) {
    saveSetting("progressColor", progressColor);
  }
}

function toggleInventionFilter() {
  showInventionFilter = !showInventionFilter;
  saveSetting("showInventionFilter", showInventionFilter);

  updateInventionFilterUi();
  settingsWindow.refresh();
  render();
}

function toggleArchFilter() {
  showArchFilter = !showArchFilter;
  saveSetting("showArchFilter", showArchFilter);

  updateArchFilterUi();
  settingsWindow.refresh();
  render();
}

function toggleArchArtefacts() {
  showArchArtefacts = !showArchArtefacts;
  saveSetting("showArchArtefacts", showArchArtefacts);

  settingsWindow.refresh();
  render();
}

function setSkillVisible(skill: TrackableSkill, visible: boolean) {
  if (visibleSkills[skill] === visible) return;

  visibleSkills = {
    ...visibleSkills,
    [skill]: visible,
  };
  saveSetting("visibleSkills", visibleSkills);

  updateSkillTabs();
  settingsWindow.refresh();
  render();
}

function toggleUnknownSection() {
  hideUnknownSection = !hideUnknownSection;
  saveSetting("hideUnknownSection", hideUnknownSection);

  settingsWindow.refresh();
  render();
}

function updateTrackerSizeUi() {
  tracker.style.setProperty("--tracker-size", `${trackerSize}px`);
}

function updateGoalDisplayUi() {
  document.body.classList.toggle("hide-goal-progress", !showGoalProgress);
  document.documentElement.style.setProperty("--progress", progressColor);
}

function setTrackerSize(value: number, persist: boolean) {
  trackerSize = normalizeTrackerSize(value);
  updateTrackerSizeUi();

  if (persist) {
    saveSetting("trackerSize", trackerSize);
  }

  settingsWindow.refresh();
}

function updateInventionFilterUi() {
  if (!inventionFilters) return;

  const visible = activeSkillTab === "invention" && showInventionFilter;
  inventionFilters.classList.toggle("visible", visible);

  if (!visible) {
    inventionAddMenuOpen = false;
    updateInventionAddMenu();
  }
}

function updateDivinationAddUi() {
  const visible = activeSkillTab === "divination";
  divinationAdd.classList.toggle("visible", visible);

  if (!visible) {
    divinationAddMenuOpen = false;
    updateDivinationAddMenu();
  }
}

function updateHunterAddUi() {
  const visible = activeSkillTab === "hunter";
  hunterAdd.classList.toggle("visible", visible);

  if (!visible) {
    hunterAddMenuOpen = false;
    updateHunterAddMenu();
  }
}

function updateArchFilterUi() {
  if (!archFilters) return;

  archFilters.classList.toggle(
    "visible",
    activeSkillTab === "archaeology" && showArchFilter,
  );
}

function updateSkillTabs() {
  const enabledSkills = (Object.keys(visibleSkills) as TrackableSkill[]).filter(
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
    activeSkillTab === "all" && enabledSkills.length === 1
      ? enabledSkills[0]
      : activeSkillTab !== "all" && !isTabVisible(activeSkillTab)
        ? enabledSkills.length === 1
          ? enabledSkills[0]
          : "all"
        : activeSkillTab;

  if (nextActiveTab !== activeSkillTab) {
    activeSkillTab = nextActiveTab;
    saveSetting("activeTab", activeSkillTab);

    document.querySelectorAll<HTMLElement>(".skill-tab").forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.skill === activeSkillTab);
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
    (entry) => entry.filter === archFilter,
  );
  archFilterButton.innerText = `Dig Site: ${activeFilter!.label}`;
}

function normalizeArchItemName(value: string) {
  return value.trim().toLowerCase();
}

function matchesArchFilter(item: string) {
  if (archFilter === "all" || !showArchFilter) return true;

  const normalizedItem = normalizeArchItemName(item);
  if (isDamagedArtefact(item)) {
    const artifact = normalizedItem.replace(/\s*\(damaged\)\s*$/, "");
    return digsiteArtifacts[archFilter].some((prefix) => {
      const normalizedPrefix = normalizeArchItemName(prefix);
      return artifact === normalizedPrefix ||
        artifact.startsWith(`${normalizedPrefix} `);
    });
  }

  return digsiteMaterials[archFilter].some(
    (material) => normalizeArchItemName(material) === normalizedItem,
  );
}

function updateInventionFilterButton() {
  if (!inventionFilterButton) return;

  const activeFilter = inventionFilterCycle.find(
    (entry) => entry.filter === inventionFilter,
  );
  inventionFilterButton.innerText = `Filter: ${activeFilter!.label}`;
}

function getAvailableInventionMaterials(
  data: SaveData,
): readonly InventionOption[] {
  return getInventionOption().filter(
    (material) =>
      (inventionFilter === "all" || material.filter === inventionFilter) &&
      !data.items[material.item],
  );
}

function updateInventionAddMenu() {
  const data = getSaveData();
  const materials = getAvailableInventionMaterials(data);
  inventionAddMenu.replaceChildren();

  for (const material of materials) {
    const button = document.createElement("button");
    button.className = [
      "invention-add-option",
      material.colorClass || "invention-part-option",
    ].join(" ");
    button.type = "button";
    button.dataset.material = material.item;
    button.textContent = titleCase(material.item);
    inventionAddMenu.append(button);
  }

  const addAllButton = document.createElement("button");
  addAllButton.className = "invention-add-all-option";
  addAllButton.type = "button";
  addAllButton.dataset.action = "add-all";
  addAllButton.textContent = "Add All";
  inventionAddMenu.append(addAllButton);

  inventionAddMenu.hidden = !inventionAddMenuOpen;
  inventionAddButton.disabled = materials.length === 0;
  inventionAddButton.title = materials.length === 0
    ? "All materials in this filter are already tracked"
    : "Add an Invention material";
  positionAddMenu(inventionAddMenu);
}

function positionAddMenu(menu: HTMLElement) {
  menu.style.removeProperty("transform");
  if (menu.hidden) return;

  const app = document.querySelector(".app") as HTMLElement | null;
  if (!app) return;

  const menuRight = menu.getBoundingClientRect().right;
  const appRight = app.getBoundingClientRect().right;
  const shift = Math.min(0, appRight - menuRight);

  if (shift < 0) {
    menu.style.transform = `translateX(${Math.floor(shift)}px)`;
  }
}

function addInventionMaterials(items: readonly string[]) {
  const data = getSaveData();
  const optionsByItem = new Map(
    getInventionOption().map((option) => [option.item, option]),
  );
  const addedItems: string[] = [];

  for (const item of items) {
    const material = optionsByItem.get(item);
    if (!material || data.items[material.item]) continue;

    data.items[material.item] = {
      count: 0,
      goal: null,
      skill: "invention",
      source: material.source,
      colorClass: material.colorClass,
    };
    addedItems.push(material.item);
  }

  if (addedItems.length === 0) {
    updateInventionAddMenu();
    return;
  }

  saveData(data);

  inventionAddMenuOpen = false;
  updateInventionAddMenu();
  render();
}

function getAvailableDivinationItems(data: SaveData) {
  const tracked = new Set(
    Object.keys(data.items).map((item) => item.toLowerCase()),
  );
  return getDivinationOptions().filter((option) => !tracked.has(option.item));
}

function updateDivinationAddMenu() {
  const options = getAvailableDivinationItems(getSaveData());
  divinationAddMenu.replaceChildren();

  for (const group of ["energy", "chronicles"] as const) {
    const groupOptions = options.filter((option) => option.group === group);
    if (groupOptions.length === 0) continue;

    const heading = document.createElement("div");
    heading.className = "divination-add-group";
    heading.textContent = titleCase(group);
    divinationAddMenu.append(heading);

    for (const option of groupOptions) {
      const button = document.createElement("button");
      button.className = [
        "divination-add-option",
        option.colorClass || "",
      ].filter(Boolean).join(" ");
      button.type = "button";
      button.dataset.item = option.item;
      button.textContent = titleCase(option.item);
      divinationAddMenu.append(button);
    }
  }

  const addAllButton = document.createElement("button");
  addAllButton.className = "divination-add-all-option";
  addAllButton.type = "button";
  addAllButton.dataset.action = "add-all";
  addAllButton.textContent = "Add All";
  divinationAddMenu.append(addAllButton);

  divinationAddMenu.hidden = !divinationAddMenuOpen;
  divinationAddButton.disabled = options.length === 0;
  divinationAddButton.title = options.length === 0
    ? "All Divination items are already tracked"
    : "Add a Divination item";
  positionAddMenu(divinationAddMenu);
}

function addDivinationItems(items: readonly string[]) {
  const data = getSaveData();
  const optionsByItem = new Map(
    getDivinationOptions().map((option) => [option.item, option]),
  );
  let added = false;

  for (const item of items) {
    const option = optionsByItem.get(item);
    if (!option || data.items[item]) continue;

    data.items[item] = {
      count: 0,
      goal: null,
      skill: "divination",
      source: option.group,
    };
    added = true;
  }

  if (!added) {
    updateDivinationAddMenu();
    return;
  }

  saveData(data);
  divinationAddMenuOpen = false;
  updateDivinationAddMenu();
  render();
}

function getAvailableHunterItems(data: SaveData) {
  const tracked = new Set(
    Object.keys(data.items).map((item) => item.toLowerCase()),
  );
  return getHunterOptions().filter((option) => !tracked.has(option.item));
}

function updateHunterAddMenu() {
  const options = getAvailableHunterItems(getSaveData());
  hunterAddMenu.replaceChildren();

  for (const { group, label } of hunterGroups) {
    const groupOptions = options.filter((option) => option.group === group);
    if (groupOptions.length === 0) continue;

    const heading = document.createElement("div");
    heading.className = "hunter-add-group";
    heading.textContent = label;
    hunterAddMenu.append(heading);

    for (const option of groupOptions) {
      const button = document.createElement("button");
      button.className = "hunter-add-option";
      button.type = "button";
      button.dataset.item = option.item;
      button.textContent = titleCase(option.item);
      hunterAddMenu.append(button);
    }
  }

  const addAllButton = document.createElement("button");
  addAllButton.className = "hunter-add-all-option";
  addAllButton.type = "button";
  addAllButton.dataset.action = "add-all";
  addAllButton.textContent = "Add All";
  hunterAddMenu.append(addAllButton);

  hunterAddMenu.hidden = !hunterAddMenuOpen;
  hunterAddButton.disabled = options.length === 0;
  hunterAddButton.title = options.length === 0
    ? "All Hunter items are already tracked"
    : "Add a Hunter item";
  positionAddMenu(hunterAddMenu);
}

function addHunterItems(items: readonly string[]) {
  const data = getSaveData();
  const optionsByItem = new Map(
    getHunterOptions().map((option) => [option.item, option]),
  );
  let added = false;

  for (const item of items) {
    const option = optionsByItem.get(item);
    if (!option || data.items[item]) continue;

    data.items[item] = {
      count: 0,
      goal: null,
      skill: "hunter",
      source: option.group,
    };
    added = true;
  }

  if (!added) {
    updateHunterAddMenu();
    return;
  }

  saveData(data);
  hunterAddMenuOpen = false;
  updateHunterAddMenu();
  render();
}

function updateTabToolbar(hasItems: boolean) {
  const hasControls =
    (activeSkillTab === "invention" && showInventionFilter) ||
    (activeSkillTab === "archaeology" && showArchFilter) ||
    activeSkillTab === "divination" ||
    activeSkillTab === "hunter";
  const hasSections = activeSkillTab === "invention" ||
    activeSkillTab === "archaeology" ||
    activeSkillTab === "divination" ||
    activeSkillTab === "hunter";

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
  if (activeSkillTab === "all") return "All Items";
  if (activeSkillTab === "seren") return "Spirits Rewards";

  return titleCase(activeSkillTab);
}

function getSortedGroupLabel() {
  if (sortMode === "recent") return "Recent";
  if (sortMode === "alpha") return "A-Z";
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
  positionAddMenu(inventionAddMenu);
  positionAddMenu(divinationAddMenu);
  positionAddMenu(hunterAddMenu);
}).observe(skillTabs);

requestAnimationFrame(updateSkillTabScrollButtons);

document.querySelectorAll(".skill-tab").forEach((tab) => {
  tab.addEventListener("click", (e: Event) => {
    const target = e.currentTarget as HTMLElement;

    activeSkillTab = (target.dataset.skill as SkillType) || "all";
    saveSetting("activeTab", activeSkillTab);

    document.querySelectorAll(".skill-tab").forEach((btn) => {
      btn.classList.remove("active");
    });

    target.classList.add("active");

    closeTabActionsMenu();
    goalDraft = null;
    countEditItem = null;
    countDraft = null;
    updateInventionFilterUi();
    updateDivinationAddUi();
    updateHunterAddUi();
    updateArchFilterUi();
    settingsWindow.refresh();
    render();
  });
});

function toggleSettings(item: string) {
  const data = getSaveData();
  if (!data.items[item]) return;
  goalDraft = null;
  countEditItem = null;
  countDraft = null;
  openSettingsItem = openSettingsItem === item ? null : item;

  render();
}

function cycleSortMode() {
  sortMode =
    sortMode === "recent" ? "alpha" : sortMode === "alpha" ? "count" : "recent";
  saveSetting("sortMode", sortMode);

  render();
}

function clearGoal(item: string) {
  const data = getSaveData();
  if (!data.items[item]) return;

  data.items[item].goal = null;
  goalDraft = null;

  saveData(data);
  render();
}

function setGoal(item: string) {
  const data = getSaveData();
  if (!data.items[item]) return;

  const input = document.getElementById(`goal-${item}`) as HTMLInputElement;
  if (!input) return;

  const value = input.value.trim();

  if (value === "") {
    data.items[item].goal = null;
  } else {
    const goal = parseInt(value, 10);
    if (isNaN(goal) || goal <= 0) {
      showMessage("Goal must be a positive number.");
      return;
    }
    data.items[item].goal = goal;
  }

  goalDraft = null;
  saveData(data);
  render();
}

function resetItem(item: string) {
  const data = getSaveData();
  if (!data.items[item]) return;

  data.items[item].count = 0;
  if (countEditItem === item) {
    countEditItem = null;
    countDraft = null;
  }
  saveData(data);
  render();
}

function editCount(item: string) {
  const data = getSaveData();
  if (!data.items[item] || openSettingsItem !== item) return;

  countEditItem = item;
  countDraft = {
    item,
    value: String(data.items[item].count),
    focused: true,
  };
  render();
}

function saveCount(item: string) {
  const data = getSaveData();
  const trackedItem = data.items[item];
  if (!trackedItem || countEditItem !== item) return;

  const input = tracker.querySelector<HTMLInputElement>(".item-count-input");
  if (!input) return;

  const value = input.value.trim();
  const count = Number(value);
  if (value === "" || !Number.isSafeInteger(count) || count < 0) {
    showMessage("Count must be a whole number of 0 or more.");
    input.focus();
    input.select();
    return;
  }

  trackedItem.count = count;
  countEditItem = null;
  countDraft = null;
  saveData(data);
  render();
}

function deleteItem(item: string) {
  const data = getSaveData();
  if (goalDraft?.item === item) goalDraft = null;
  if (countEditItem === item) {
    countEditItem = null;
    countDraft = null;
  }
  if (openSettingsItem === item) {
    openSettingsItem = null;
  }
  const skill = data.items[item]?.skill;
  delete data.items[item];
  saveData(data);
  if (skill === "invention") updateInventionAddMenu();
  if (skill === "divination") updateDivinationAddMenu();
  if (skill === "hunter") updateHunterAddMenu();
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
  goalDraft = null;
  countEditItem = null;
  countDraft = null;

  if (activeSkillTab === "all") {
    data.items = {};
    openSettingsItem = null;

    saveData(data);
    updateInventionAddMenu();
    updateDivinationAddMenu();
    updateHunterAddMenu();
    render();
    return;
  }

  for (const item of Object.keys(data.items)) {
    if (isItemInActiveTab(data.items[item])) {
      delete data.items[item];

      if (openSettingsItem === item) {
        openSettingsItem = null;
      }
    }
  }

  saveData(data);
  updateInventionAddMenu();
  updateDivinationAddMenu();
  updateHunterAddMenu();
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
  countEditItem = null;
  countDraft = null;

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
      openSettingsItem = null;
      goalDraft = null;
      countEditItem = null;
      countDraft = null;
      applySavedSettings(data);

      updateCountPositionUi();
      updateItemDisplayUi();
      updateInventionFilterUi();
      updateDivinationAddUi();
      updateHunterAddUi();
      updateArchFilterUi();
      updateSkillTabs();
      updateInventionAddMenu();
      updateDivinationAddMenu();
      updateHunterAddMenu();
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

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function titleCase(text: string) {
  return text.replace(/(^|[\s\-\(])([a-z])/g, (_match, prefix, char) => {
    return prefix + char.toUpperCase();
  });
}

function getItemName(
  itemName: string,
  skill: InternalSkillType | undefined,
  useShortInventionNames: boolean,
) {
  if (!useShortInventionNames || skill !== "invention") return itemName;

  return itemName.replace(/\s+(?:components|parts)$/i, "");
}

function escapeAttr(value: string) {
  return escapeHtml(value);
}

function bindRowEvents() {
  tracker.addEventListener("click", (e: Event) => {
    const clicked = e.target as HTMLElement;
    const itemRow = clicked.closest(
      ".item-row[data-item]",
    ) as HTMLElement | null;
    if (!itemRow) return;

    const target = clicked.closest(".icon-btn") as HTMLElement | null;

    if (target) {
      const item = itemRow.dataset.item || "";

      if (target.classList.contains("clear-goal")) {
        clearGoal(item);
      } else if (target.classList.contains("save-goal")) {
        setGoal(item);
      } else if (target.classList.contains("edit-count")) {
        editCount(item);
      } else if (target.classList.contains("save-count")) {
        saveCount(item);
      } else if (target.classList.contains("reset-item")) {
        resetItem(item);
      } else if (target.classList.contains("delete-item")) {
        deleteItem(item);
      }
      return;
    }

    if (clicked.closest(".item-count-input")) return;
    if (clicked.closest(".item-settings-panel")) return;

    if (itemRow) toggleSettings(itemRow.dataset.item || "");
  });

  tracker.addEventListener("keydown", (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).classList.contains("item-count-input")) {
      if (e.key === "Enter") {
        e.preventDefault();
        saveCount(countEditItem || "");
      } else if (e.key === "Escape") {
        e.preventDefault();
        countEditItem = null;
        countDraft = null;
        render();
      }
      return;
    }

    if (e.key !== "Enter" && e.key !== " ") return;

    const mainRow = e.target as HTMLElement;
    if (!mainRow.classList.contains("item-main-row")) return;

    const itemRow = mainRow.closest(
      ".item-row[data-item]",
    ) as HTMLElement | null;
    if (!itemRow) return;

    e.preventDefault();
    toggleSettings(itemRow.dataset.item || "");
  });
}

bindRowEvents();

document.querySelectorAll(".skill-tab").forEach((btn) => {
  btn.classList.remove("active");
});

const savedTabButton = document.querySelector(
  `.skill-tab[data-skill="${activeSkillTab}"]`,
);

if (savedTabButton) {
  savedTabButton.classList.add("active");
}

updateInventionFilterButton();
updateInventionFilterUi();
updateArchFilterButton();
updateArchFilterUi();
updateSkillTabs();
updateInventionAddMenu();
updateDivinationAddUi();
updateDivinationAddMenu();
updateHunterAddUi();
updateHunterAddMenu();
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
    (entry) => entry.filter === inventionFilter,
  );
  const nextIndex = (currentIndex + 1) % inventionFilterCycle.length;
  inventionFilter = inventionFilterCycle[nextIndex].filter;

  updateInventionFilterButton();
  updateInventionAddMenu();
  render();
});

archFilterButton?.addEventListener("click", () => {
  const currentIndex = archFilterCycle.findIndex(
    (entry) => entry.filter === archFilter,
  );
  const nextIndex = (currentIndex + 1) % archFilterCycle.length;
  archFilter = archFilterCycle[nextIndex].filter;

  updateArchFilterButton();
  render();
});

inventionAddButton?.addEventListener("click", () => {
  if (inventionAddButton.disabled) return;
  inventionAddMenuOpen = !inventionAddMenuOpen;
  updateInventionAddMenu();
});

inventionAddMenu?.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest(
    "button[data-material], button[data-action]",
  ) as HTMLButtonElement | null;
  if (!button) return;

  if (button.dataset.action === "add-all") {
    addInventionMaterials(
      getAvailableInventionMaterials(getSaveData()).map((material) => material.item),
    );
    return;
  }

  addInventionMaterials([button.dataset.material || ""]);
});

divinationAddButton?.addEventListener("click", () => {
  if (divinationAddButton.disabled) return;
  divinationAddMenuOpen = !divinationAddMenuOpen;
  updateDivinationAddMenu();
});

divinationAddMenu?.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest(
    "button[data-item], button[data-action]",
  ) as HTMLButtonElement | null;
  if (!button) return;

  if (button.dataset.action === "add-all") {
    addDivinationItems(
      getAvailableDivinationItems(getSaveData()).map((option) => option.item),
    );
    return;
  }

  addDivinationItems([button.dataset.item || ""]);
});

hunterAddButton?.addEventListener("click", () => {
  if (hunterAddButton.disabled) return;
  hunterAddMenuOpen = !hunterAddMenuOpen;
  updateHunterAddMenu();
});

hunterAddMenu?.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest(
    "button[data-item], button[data-action]",
  ) as HTMLButtonElement | null;
  if (!button) return;

  if (button.dataset.action === "add-all") {
    addHunterItems(
      getAvailableHunterItems(getSaveData()).map((option) => option.item),
    );
    return;
  }

  addHunterItems([button.dataset.item || ""]);
});
