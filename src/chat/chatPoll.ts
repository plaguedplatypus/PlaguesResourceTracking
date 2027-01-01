// Coordinate chat discovery and staggered reader polling without changing OCR state on each tick.
import * as a1lib from "alt1/base";
import ChatReader, { type ChatPosition } from "./ChatReader";
import { createArtifactReader } from "../dialog/artifactCapture";
import { getSaveData, saveData, saveSetting, type SaveData } from "../trackerData";
import { hasSeenMessage, markSeenMessage } from "../tracking/processedMessages";
import { createPollTransaction } from "../tracking/resourceTracker";

const pollMs = 600;
const staggerMs = 300;
const appColor = a1lib.mixColor(67, 188, 188);
type Message = {
  text: string;
};

type Dependencies = {
  hasProcessed: (message: string) => boolean;
  processMessage: (message: string) => void;
  rememberProcessed: (message: string) => void;
  commitChanges: () => void;
};

// Commit completed messages even if a later parse fails.
export function processMessages(
  messages: readonly Message[],
  dependencies: Dependencies,
): void {
  try {
    for (const { text: chatLine } of messages) {
      const message = chatLine.trim();
      if (!message) continue;

      if (dependencies.hasProcessed(message)) continue;

      dependencies.processMessage(chatLine);
      dependencies.rememberProcessed(message);
    }
  } finally {
    // Commit any earlier changes even if a later message throws.
    dependencies.commitChanges();
  }
}

// Own one reader pair and one set of timers for this tracker instance.
export function createChatPoll(
  render: (highlighted?: Set<string>, data?: SaveData) => void,
  refreshSettings: () => void,
  showMessage: (text: string) => void,
) {
  let startup: number | undefined;
  let discovery: number | undefined;
  let chatTimer: number | undefined;
  let dialogStart: number | undefined;
  let dialogTimer: number | undefined;
  const artifactReader = createArtifactReader();
  const reader = new ChatReader();
  let pendingChatOutline: ChatPosition["mainbox"] | null = null;
  let chatFontState: "waiting" | "ready" = "waiting";
  let activeChatFontName: string | null = null;

  // Schedule discovery once and begin staggered polling after a chatbox is found.
  function start() {
    if (startup !== undefined) return;
    startup = window.setTimeout(function () {
      if (!window.alt1) {
        render();
        return;
      }

      reader.find();

      discovery = window.setInterval(function () {
        if (reader.pos === null) {
          reader.find();
          return;
        }

        window.clearInterval(discovery);
        refreshSettings();
        selectSavedChat();
        showSelectedChat(reader.pos);
        chatFontState = "waiting";
        activeChatFontName = null;
        showMessage(getChatFontWaitMessage());
        render();

        // Isolate reader failures so a failed capture does not stop the other polling loop.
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

        chatTimer = window.setInterval(() => runReaderPoll("chat", readChatbox), pollMs);

        // Keep both readers at 600 ms, but avoid blocking the UI by running
        // their synchronous OCR captures in the same interval callback.
        dialogStart = window.setTimeout(() => {
          runReaderPoll("dialog", readDialogBox);
          dialogTimer = window.setInterval(
            () => runReaderPoll("dialog", readDialogBox),
            pollMs,
          );
        }, staggerMs);
      }, 1000);
    }, 50);
  }

  // Cancel both startup delays and all reader intervals, allowing a later restart.
  function stop() {
    window.clearTimeout(startup);
    window.clearInterval(discovery);
    window.clearInterval(chatTimer);
    window.clearTimeout(dialogStart);
    window.clearInterval(dialogTimer);
    startup = undefined;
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
    refreshSettings();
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
    refreshSettings();
  }

  // Outline the selected box for two seconds, deferring until OCR locates its left edge.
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

  // Commit a newly detected artefact before marking the dialog text as seen.
  function readDialogBox() {
    const result = artifactReader.poll();
    if (!result) return;

    const transaction = createPollTransaction(render);
    transaction.increment([{ item: result.item, amount: result.quantity, skill: result.source }], result.item);
    transaction.commit();

    markSeenMessage(result.rawText);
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

    const transaction = createPollTransaction(render);
    processMessages(messages, {
      hasProcessed: hasSeenMessage,
      processMessage: transaction.processMessage,
      rememberProcessed: markSeenMessage,
      commitChanges: transaction.commit,
    });
  }

  // Explain how to resume tracking when no supported font is readable.
  function getChatFontWaitMessage(): string {
    return "Waiting for readable 10pt, 12pt, 14pt, or 16pt chat. Change the RuneScape chat font, then click Find Chat.";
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

    refreshSettings();
    selectSavedChat();

    showSelectedChat(found);
    showMessage(getChatFontWaitMessage());
  }

  return {
    start, stop, selectChat, findChat: refreshChatboxes,
    // Supply the detected box types in the same order used by saved chat indices.
    chatTypes: () => reader.pos?.boxes.map(box => box.type) ?? [],
  };
}
