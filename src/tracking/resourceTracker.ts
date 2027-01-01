// Apply recognized gains to tracker counts and sessions in one commit per reader poll.
import { processInventionMaterials } from "../invention/InventionParser";
import { getUpdateId, parseSkillMessage } from "./SkillTracker";
import { isIgnoredMessage } from "./trackerMessages";
import { getChatTime, rememberGain } from "./processedMessages";
import { getLastCompletedGain, recordSession, type SessionGain } from "../session/sessionTracker";
import { getSaveData, saveData, type SaveData, type ItemUpdate } from "../trackerData";
import { settings, isItemInActiveTab } from "../trackerSettings";

export type GainsChanged = (highlighted: Set<string>, data: SaveData) => void;
const timestampRegex = /\[\d{2}:\d{2}:\d{2}\]/g;

// Keep gain order and timestamps while committing both trackers once per poll.
export function createPollTransaction(onChanged: GainsChanged) {
  let data: SaveData | null = null;
  const gains: SessionGain[] = [];
  let affectsView = false;
  const highlightedItems = new Set<string>();

  // Skip previously counted chat gains before updating the poll's item snapshot and session batch.
  function increment(updates: ItemUpdate[], highlightItem?: string, chatLine?: string) {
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
  }

  return {
    increment,
    // Pass the original line through parsing so the batch can recover its timestamp.
    processMessage: (line: string) => processChatLine(line, increment),
    // Record the session batch and save counts once, redrawing only when the selected tab is affected.
    commit() {
      if (!data || !gains.length) return;
      recordSessionSafely(gains);
      saveData(data);
      if (affectsView) onChanged(highlightedItems, data);
    },
  };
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

// Initialize missing tracker entries without changing existing goals.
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

// Highlight source-specific entries for the current batch.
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
