// Connect tracker views, settings, session data and Alt1 readers at startup.
import { createChatPoll } from "./chat/chatPoll";
import { createEnergyPoll } from "./inventory/energyPoll";
import { settings } from "./trackerSettings";
import { getSaveData } from "./trackerData";
import { exportData, importData } from "./trackerBackup";
import { createSkillTabs } from "./ui/skillTabs";
import { createTrackerPreferences } from "./ui/trackerPreferences";
import { clearSession, getHistoryDays, hasSession, hasSessionData, setHistoryDays } from "./session/sessionTracker";
import { exportSessionCsv } from "./session/csvExport";
import { trackerVersion } from "./updates/updateNotes";
import { showPatchNotes } from "./updates/patchNotes";
import { createSettingsWindow } from "./ui/Settings";
import "./ui/style.css";

const messageDurationMs = 5000;

const appCog = document.querySelector(".app-cog") as HTMLElement;
const sessionQuickButton = document.querySelector(".session-quick-button",) as HTMLElement | null;

const tracker = document.querySelector(".tracker") as HTMLElement;
const message = document.querySelector(".tracker-message") as HTMLElement;
let messageTimer: number | undefined;

const tabs = createSkillTabs(tracker, showMessage, refreshSettings);
const preferences = createTrackerPreferences(tracker, tabs, refreshSettings);
const chat = createChatPoll(tabs.render, refreshSettings, showMessage);
const energy = createEnergyPoll(tabs.render);
const settingsWindow = createSettingsWindow({
  // Combine live reader and session information with current preferences for the Settings window.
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
  ...preferences.actions,
  setHistoryDays,
  exportData,
  // Refresh the tracker controls only after the backup has been applied.
  importData: file => importData(file, restoreTracker, showMessage),
  showPatchNotes,
});

tabs.initialize();
refreshSettings();
preferences.applyDisplay();
tabs.render();
chat.start();
energy.start();
window.addEventListener("pagehide", event => {
  energy.stop();
  if (!event.persisted) chat.stop();
});
window.addEventListener("pageshow", event => {
  if (event.persisted) energy.start();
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

appCog?.addEventListener("click", function () {
  settingsWindow.show("general");
});

sessionQuickButton?.addEventListener("click", () => {
  settingsWindow.show("session");
});

// Keep popup controls and the tracker status indicator synchronized.
function refreshSettings(): void {
  settingsWindow.refresh();
}

// Reconcile open controls and drafts after a successful backup import.
function restoreTracker(): void {
  tabs.restoreSelection();
  preferences.applyDisplay();
  refreshSettings();
  tabs.render();
}

// Display a temporary tracking status or the Alt1 installation link.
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
