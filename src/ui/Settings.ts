// Manage the Settings popup, its pages and the session status shared with the tracker.
import { mountSession } from "./session";
import { getSessionStatus, type SessionStatus } from "../session/sessionTracker";
import type { ChatboxType } from "../chat/chatTypes";
import type { CountPosition, HistoryDays, ItemDisplay, TrackableSkill } from "../trackerData";
import "./settings.css";

type SettingsPage = "general" | "skills" | "data" | "session";

type State = {
  chatTypes: readonly ChatboxType[];
  selectedChat: string;
  fishingUsePorters: boolean;
  shortInventionNames: boolean;
  countPosition: CountPosition;
  itemDisplay: ItemDisplay;
  showAllTabIcons: boolean;
  showGoalProgress: boolean;
  progressColor: string;
  showInventionFilter: boolean;
  showArchFilter: boolean;
  showArchArtefacts: boolean;
  trackedSkills: Readonly<Record<TrackableSkill, boolean>>;
  hideUnknownSection: boolean;
  trackerSize: number;
  historyDays: HistoryDays;
  hasSession: boolean;
  canExportSession: boolean;
  version: string;
};

type Actions = {
  getState(): State;
  selectChat(value: string): void;
  findChat(): void;
  clearSession(): void;
  exportSessionCsv(): Promise<void>;
  togglePorters(): void;
  toggleShortNames(): void;
  setCountPosition(position: CountPosition): void;
  setItemDisplay(display: ItemDisplay): void;
  toggleAllIcons(): void;
  toggleGoalProgress(): void;
  setProgressColor(value: string, persist: boolean): void;
  toggleInventionFilter(): void;
  toggleArchFilter(): void;
  toggleArchArtefacts(): void;
  setSkillVisible(skill: TrackableSkill, visible: boolean): void;
  toggleUnknownSection(): void;
  setTrackerSize(value: number, persist: boolean): void;
  setHistoryDays(days: HistoryDays): void;
  exportData(): void;
  importData(file: File): void;
  showPatchNotes(targetDocument: Document): void;
};

type windowController = {
  show(page?: SettingsPage): void;
  refresh(): void;
};

type Confirmation = {
  title: string;
  message: string;
  confirmLabel: string;
};

// Coordinate the Settings popup and tracker activity indicator.
export function createSettingsWindow(
	actions: Actions,
): windowController {
  let settingsWindow: Window | null = null;
  let initializedWindow: Window | null = null;
  let activePage: SettingsPage = "general";
  let lastStatus = getSessionStatus();
  let exportingSession = false;

  // Open or reuse the popup and focus the requested page.
  function show(page: SettingsPage = "general"): void {
    activePage = page;

    if (!settingsWindow || settingsWindow.closed) {
      settingsWindow = window.open("", "settingsWindow", "width=375,height=300");
      initializedWindow = null;
      window.setTimeout(initialize, 50);
    } else if (initializedWindow === settingsWindow) {
      showPage(settingsWindow.document, activePage);
      refresh();
    }

    settingsWindow?.focus();
  }

  // Wait for the popup body and bind controls once per window.
  function initialize(): void {
    if (!settingsWindow || settingsWindow.closed) return;
    const doc = settingsWindow.document;
    if (!doc.body) {
      window.setTimeout(initialize, 50);
      return;
    }

    if (initializedWindow !== settingsWindow) {
      initializeDocument(doc);
      bindEvents(doc);
      initializedWindow = settingsWindow;
      showPage(doc, activePage);
    }

    refresh();
  }

  // Update the main status even when the Settings controls are unavailable.
  function refresh(): void {
    lastStatus = getSessionStatus();
    updateStatus(document, lastStatus);

    if (
      !settingsWindow ||
      settingsWindow.closed ||
      initializedWindow !== settingsWindow
    ) {
      return;
    }

    const doc = settingsWindow.document;
    const state = actions.getState();
    updateChatSelector(doc, state);
    updateSwitch(
      doc,
      ".fishing-porters-toggle",
      state.fishingUsePorters,
      state.fishingUsePorters
        ? "Porter tracking is enabled."
        : "Porter tracking is disabled.",
    );
    updateSwitch(
      doc,
      ".short-invention-names-toggle",
      state.shortInventionNames,
      "Shorten Invention names in the main tracker.",
    );
    updateSwitch(
      doc,
      ".all-tab-icons-toggle",
      state.showAllTabIcons,
      state.showAllTabIcons
        ? "Item icons are shown."
        : "Item icons are hidden.",
    );
    updateSwitch(
      doc,
      ".goal-progress-toggle",
      state.showGoalProgress,
      "Show goal progress bars.",
    );
    const progressColor = doc.querySelector(
      ".goal-progress-color",
    ) as HTMLInputElement | null;
    if (progressColor) progressColor.value = state.progressColor;
    updateSwitch(
      doc,
      ".invention-filter-toggle",
      state.showInventionFilter,
      state.showInventionFilter
        ? "Invention filter is visible."
        : "Invention filter is hidden.",
    );
    updateSwitch(
      doc,
      ".archaeology-filter-toggle",
      state.showArchFilter,
      state.showArchFilter
        ? "Dig Site filter is visible."
        : "Dig Site filter is hidden.",
    );
    updateSwitch(
      doc,
      ".archaeology-artefact-toggle",
      state.showArchArtefacts,
      state.showArchArtefacts
        ? "Artefacts are visible."
        : "Artefacts are hidden.",
    );
    doc
      .querySelectorAll<HTMLInputElement>(".settings-tracked-skill input")
      .forEach((input) => {
        input.checked = state.trackedSkills[input.dataset.skill as TrackableSkill];
      });
    updateSwitch(
      doc,
      ".hide-unknown-section-toggle",
      state.hideUnknownSection,
      state.hideUnknownSection
        ? "Uncategorized items are hidden."
        : "Uncategorized items are shown.",
    );
    updateCountPosition(doc, state.countPosition);
    updateItemDisplay(doc, state.itemDisplay);
    const historyDays = doc.querySelector(".settings-history-days") as HTMLSelectElement | null;
    if (historyDays) historyDays.value = String(state.historyDays);

    const trackerSize = doc.querySelector(
      ".tracker-size",
    ) as HTMLInputElement | null;
    const trackerSizeValue = doc.querySelector(".tracker-size-value");
    if (trackerSize && trackerSizeValue) {
      trackerSize.value = String(state.trackerSize);
      trackerSizeValue.textContent = `${state.trackerSize}px`;
    }

    const clearSession = doc.querySelector(
      ".clear-session",
    ) as HTMLButtonElement | null;
    if (clearSession) {
      clearSession.disabled = !state.hasSession;
      clearSession.title = state.hasSession
        ? "Clear saved activity"
        : "No activity to clear";
    }

    const exportSession = doc.querySelector(
      ".export-session-csv",
    ) as HTMLButtonElement | null;
    if (exportSession) {
      exportSession.disabled = exportingSession || !state.canExportSession;
      exportSession.textContent = exportingSession ? "Loading prices..." : "Export Session CSV";
      exportSession.title = state.canExportSession
        ? "Export daily item totals as CSV"
        : state.hasSession
          ? "No item gains to export"
          : "No activity to export";
    }

    const version = doc.querySelector(".settings-version-label");
    if (version) version.textContent = `${state.version} Patch Notes`;
  }

  // Select the requested page and mount the session view when needed.
  function showPage(doc: Document, page: SettingsPage): void {
    activePage = page;
    setActivePage(doc, activePage);
    if (activePage !== "session") return;

    const host = doc.querySelector(".settings-session-host") as HTMLElement | null;
    if (host) mountSession(host);
  }

  // Prepare the popup document with tracker styles and Settings controls.
  function initializeDocument(doc: Document): void {
    doc.head.replaceChildren(...cloneStyles(doc));
    doc.title = "Settings";

    doc.body.className = "nis settings-window-body";
    doc.body.innerHTML = markup();
  }

  // Connect popup events to tracker actions for the lifetime of this document.
  function bindEvents(doc: Document): void {
    const chat = doc.querySelector(".chat") as HTMLSelectElement;
    chat.addEventListener("change", () => {
      if (chat.value !== "") actions.selectChat(chat.value);
    });

    doc
      .querySelectorAll<HTMLButtonElement>(
        ".settings-sidebar-item[data-page]",
      )
      .forEach((button) => {
        button.addEventListener("click", () => {
          showPage(doc, button.dataset.page as SettingsPage);
          if (activePage === "data") refresh();
        });
      });
    doc.querySelector(".find-chat")?.addEventListener("click", actions.findChat);
    doc.querySelector(".export-session-csv")?.addEventListener("click", async () => {
      if (exportingSession || !actions.getState().canExportSession) return;
      exportingSession = true;
      refresh();
      try {
        await actions.exportSessionCsv();
      } finally {
        exportingSession = false;
        refresh();
      }
    });
    doc.querySelector(".clear-session")?.addEventListener("click", () => {
      if (!actions.getState().hasSession) return;

      requestConfirmation(doc, {
        title: "Clear activity history?",
        message: "This removes the current run and all saved daily history.",
        confirmLabel: "Clear",
      }, () => {
        actions.clearSession();
        refresh();
      });
    });
    doc
      .querySelector(".fishing-porters-toggle input")
      ?.addEventListener("change", actions.togglePorters);
    doc
      .querySelector(".short-invention-names-toggle input")
      ?.addEventListener("change", actions.toggleShortNames);
    doc
      .querySelector(".all-tab-icons-toggle input")
      ?.addEventListener("change", actions.toggleAllIcons);
    doc
      .querySelector(".goal-progress-toggle input")
      ?.addEventListener("change", actions.toggleGoalProgress);
    const progressColor = doc.querySelector(
      ".goal-progress-color",
    ) as HTMLInputElement | null;
    progressColor?.addEventListener("input", () => {
      actions.setProgressColor(progressColor.value, false);
    });
    progressColor?.addEventListener("change", () => {
      actions.setProgressColor(progressColor.value, true);
    });
    doc
      .querySelector(".invention-filter-toggle input")
      ?.addEventListener("change", actions.toggleInventionFilter);
    doc
      .querySelector(".archaeology-filter-toggle input")
      ?.addEventListener("change", actions.toggleArchFilter);
    doc
      .querySelector(".archaeology-artefact-toggle input")
      ?.addEventListener("change", actions.toggleArchArtefacts);
    doc
      .querySelectorAll<HTMLInputElement>(".settings-tracked-skill input")
      .forEach((input) => {
        input.addEventListener("change", () => {
          actions.setSkillVisible(
            input.dataset.skill as TrackableSkill,
            input.checked,
          );
        });
      });
    doc
      .querySelector(".hide-unknown-section-toggle input")
      ?.addEventListener("change", actions.toggleUnknownSection);
    doc.querySelectorAll<HTMLButtonElement>(".settings-count-position-option").forEach(
      (button) => {
        button.addEventListener("click", () => {
          actions.setCountPosition(button.dataset.position as CountPosition);
        });
      },
    );
    doc.querySelectorAll<HTMLButtonElement>(".settings-item-display-option").forEach(
      (button) => {
        button.addEventListener("click", () => {
          actions.setItemDisplay(button.dataset.display as ItemDisplay);
        });
      },
    );
    const trackerSize = doc.querySelector(
      ".tracker-size",
    ) as HTMLInputElement | null;
    trackerSize?.addEventListener("input", () => {
      actions.setTrackerSize(Number(trackerSize.value), false);
    });
    trackerSize?.addEventListener("change", () => {
      actions.setTrackerSize(Number(trackerSize.value), true);
    });
    doc.querySelector(".settings-history-days")?.addEventListener("change", (event) => {
      const choice = (event.target as HTMLSelectElement).value;
      const days: HistoryDays = choice === "forever" ? "forever" : choice === "90" ? 90 : 30;
      const current = actions.getState().historyDays;
      if (days !== "forever" && (current === "forever" || days < current)) {
        requestConfirmation(doc, {
          title: "Shorten daily history?",
          message: `Saved days older than ${days} days will be removed.`,
          confirmLabel: "Shorten",
        }, () => {
          actions.setHistoryDays(days);
          refresh();
        });
        refresh();
        return;
      }
      actions.setHistoryDays(days);
      refresh();
    });
    doc.querySelector(".export")?.addEventListener("click", actions.exportData);

    const importInput = doc.querySelector(".import") as HTMLInputElement;
    importInput.addEventListener("change", () => {
      const file = importInput.files?.[0];
      if (file) actions.importData(file);
      importInput.value = "";
    });

    doc.querySelector(".settings-patch-notes")?.addEventListener("click", () => {
      actions.showPatchNotes(doc);
    });
  }

  // Only the activity indicator changes with time. Refresh data controls on transitions.
  window.setInterval(() => {
    const status = getSessionStatus();
    if (status === lastStatus) return;
    lastStatus = status;
    if (activePage === "data") refresh();
    else updateStatus(document, status);
  }, 1000);
  return { show, refresh };
}

// Copy the tracker styles into the popup so both documents use the same theme.
function cloneStyles(doc: Document): Node[] {
  const base = doc.createElement("base");
  base.href = document.baseURI;

  return [
    base,
    ...Array.from(
      document.head.querySelectorAll('style, link[rel="stylesheet"]'),
    ).map((node) => doc.importNode(node, true)),
  ];
}

// Ask for confirmation in the popup before running the requested action.
function requestConfirmation(
  doc: Document,
  confirmation: Confirmation,
  onConfirm: () => void,
): void {
  const existing = doc.querySelector(".tracker-confirmation-overlay");
  if (existing) {
    (
      existing.querySelector(
        ".tracker-confirmation-cancel",
      ) as HTMLButtonElement | null
    )?.focus();
    return;
  }

  const overlay = doc.createElement("div");
  overlay.className = "tracker-confirmation-overlay";

  const dialog = doc.createElement("section");
  dialog.className = "tracker-confirmation";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "tracker-confirmation-title");

  const title = doc.createElement("div");
  title.className = "tracker-confirmation-title";
  title.id = "tracker-confirmation-title";
  title.textContent = confirmation.title;

  const message = doc.createElement("div");
  message.className = "tracker-confirmation-message";
  message.textContent = confirmation.message;

  const actions = doc.createElement("div");
  actions.className = "tracker-confirmation-actions";

  const cancel = doc.createElement("button");
  cancel.type = "button";
  cancel.className = "tracker-confirmation-cancel";
  cancel.textContent = "Cancel";

  const confirm = doc.createElement("button");
  confirm.type = "button";
  confirm.className = "tracker-confirmation-confirm";
  confirm.textContent = confirmation.confirmLabel;

  let confirmed = false;
  // Dismiss the confirmation and release its event handlers.
  const close = () => {
    doc.removeEventListener("keydown", onKeyDown);
    overlay.remove();
  };
  // Handle Escape while the confirmation is open.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  cancel.addEventListener("click", close);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  confirm.addEventListener("click", () => {
    if (confirmed) return;
    confirmed = true;
    confirm.disabled = true;
    close();
    onConfirm();
  });
  doc.addEventListener("keydown", onKeyDown);

  actions.append(cancel, confirm);
  dialog.append(title, message, actions);
  overlay.append(dialog);
  doc.body.append(overlay);
  cancel.focus();
}

// Synchronize the page buttons with the visible Settings panel.
function setActivePage(doc: Document, page: SettingsPage): void {
  const validPage = page === "skills" || page === "data" || page === "session"
    ? page
    : "general";
  doc.querySelectorAll<HTMLElement>(".settings-page").forEach((element) => {
    element.hidden = element.dataset.settingsPage !== validPage;
  });
  doc
    .querySelectorAll<HTMLButtonElement>(".settings-sidebar-item[data-page]")
    .forEach((button) => {
      const selected = button.dataset.page === validPage;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-current", selected ? "page" : "false");
    });
}

// Refresh the detected chat choices and select the box used by the reader.
function updateChatSelector(
  doc: Document,
  state: State,
): void {
  const chat = doc.querySelector(".chat") as HTMLSelectElement | null;
  if (!chat) return;

  if (chat.options.length !== state.chatTypes.length + 1) {
    chat.replaceChildren(new Option("Select Chat", ""));

    for (let index = 0; index < state.chatTypes.length; index += 1) {
      const suffix = state.chatTypes.length > 1 ? ` ${index + 1}` : "";
      const label = chatTypeLabels[state.chatTypes[index]];

      chat.add(new Option(`${label}${suffix}`, String(index)));
    }
  }

  chat.value = state.selectedChat;
}
const chatTypeLabels: Record<ChatboxType, string> = {
  main: "Main chat",
  cc: "Clan chat",
  fc: "Friends chat",
  gc: "Group chat",
  gcc: "Guest clan chat",
  private: "Private chat",
  gimc: "Group ironman chat",
  unknown: "Chat window",
};

// Reflect a toggle's current state in its appearance and accessible labels.
function updateSwitch(
  doc: Document,
  selector: string,
  enabled: boolean,
  title: string,
): void {
  const control = doc.querySelector(selector) as HTMLLabelElement | null;
  const input = control?.querySelector("input") as HTMLInputElement | null;
  if (!control || !input) return;

  input.checked = enabled;
  control.title = title;
}

// Mark the selected side for item counts.
function updateCountPosition(doc: Document, position: CountPosition): void {
  doc
    .querySelectorAll<HTMLButtonElement>(".settings-count-position-option")
    .forEach((button) => {
      const selected = button.dataset.position === position;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
}

// Mark the active item layout in the display controls.
function updateItemDisplay(doc: Document, display: ItemDisplay): void {
  doc
    .querySelectorAll<HTMLButtonElement>(".settings-item-display-option")
    .forEach((button) => {
      const selected = button.dataset.display === display;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
}

// Keep the main tracker indicator in sync even with Settings closed.
function updateStatus(doc: Document, status: SessionStatus): void {
  const quickButton = doc.querySelector(
    ".session-quick-button",
  ) as HTMLButtonElement | null;
  const statusText =
    status === "running"
      ? "Active"
      : status === "paused"
        ? "Idle"
        : status === "ended"
          ? "Run ended"
          : "Waiting for a gain";

  if (quickButton && !quickButton.classList.contains(status)) {
    quickButton.classList.remove("running", "paused", "ended", "idle");
    quickButton.classList.add(status);
    quickButton.title = `Activity: ${statusText}`;
    quickButton.setAttribute("aria-label", `Activity: ${statusText}`);
  }
}

// Build the Settings pages before binding their controls.
function markup(): string {
  return `
    <div class="settings-window-panel">
      <div class="settings-window-main">
      <nav class="settings-sidebar" aria-label="Settings sections">
        <div class="settings-sidebar-title">Settings</div>
        <button class="settings-sidebar-item" type="button" data-page="general">General/UI</button>
        <button class="settings-sidebar-item" type="button" data-page="skills">Skills</button>
        <button class="settings-sidebar-item" type="button" data-page="data">Data</button>
        <div class="settings-sidebar-title"></div>
        <button class="settings-sidebar-item" type="button" data-page="session">Session</button>
      </nav>
      <div class="settings-page-content">
          <section class="settings-page" data-settings-page="general">
            <div class="settings-section">
              <div class="settings-section-title">CHAT</div>
              <div class="settings-field">
                <div class="settings-chat-row">
                  <div class="settings-field-description">Supported chat sizes: 10pt–16pt. Click Find Chat after changing the size.</div>
                  <button class="find-chat" type="button">Find Chat</button>
                </div>
                <div class="settings-chat-select-row">
                  <label for="settings-chat-window">Chat window</label>
                  <select id="settings-chat-window" class="chat"><option value="">Select Chat</option></select>
                </div>
              </div>
            </div>
            <div class="settings-section">
              <div class="settings-section-title">INTERFACE</div>
              <div class="settings-field settings-inline-field">
                <span class="settings-field-label">UI Scale:</span>
                <div class="settings-tracker-size-row">
                  <input class="tracker-size" type="range" min="10" max="16" step="1" value="12" aria-label="Tracker Size">
                  <span class="tracker-size-value">12px</span>
                </div>
              </div>
              <div class="settings-field settings-inline-field">
                <span class="settings-field-label">Count Position:</span>
                <div class="settings-segmented-control" role="group" aria-label="Count Position">
                  <button class="settings-segment-option settings-count-position-option" type="button" data-position="left">Left</button>
                  <button class="settings-segment-option settings-count-position-option" type="button" data-position="right">Right</button>
                </div>
              </div>
              <div class="settings-field settings-inline-field">
                <span class="settings-field-label">Item Display:</span>
                <div class="settings-segmented-control" role="group" aria-label="Item Display">
                  <button class="settings-segment-option settings-item-display-option" type="button" data-display="list">List</button>
                  <button class="settings-segment-option settings-item-display-option" type="button" data-display="card">Card</button>
                </div>
              </div>
                ${switchMarkup("all-tab-icons-toggle", "Item Icons", "Show icons beside items.")}
            </div>
            <div class="settings-section">
              <div class="settings-section-title">GOALS</div>
              ${switchMarkup("goal-progress-toggle", "Show Progress Bar", "Show goal progress bars.")}
              <label class="settings-field settings-inline-field">
                <span class="settings-field-label">Progress Color:</span>
                <input class="settings-color-input goal-progress-color" type="color" value="#78d86b" aria-label="Goal Progress Color">
              </label>
            </div>
          </section>
          <section class="settings-page" data-settings-page="skills" hidden>
            <div class="settings-section">
              <div class="settings-section-title">TRACKED SKILLS/EVENTS</div>
              <div class="settings-field-description">Choose tracked resources and events.</div>
              <div class="settings-tracked-skills">
                ${trackedSkillsMarkup()}
              </div>
            </div>
            <div class="settings-section">
              <div class="settings-section-title">FISHING</div>
              ${switchMarkup("fishing-porters-toggle", "Sign of the Porter", "Track fish sent through porters and bank transports.")}
            </div>
            <div class="settings-section">
              <div class="settings-section-title">INVENTION</div>
              ${switchMarkup("short-invention-names-toggle", "Short Invention Names", "Shorten component and part labels.")}
              ${switchMarkup("invention-filter-toggle", "Show Invention Filter", "Show the material filter.")}
            </div>
            <div class="settings-section">
              <div class="settings-section-title">ARCHAEOLOGY</div>
              ${switchMarkup("archaeology-filter-toggle", "Show Dig Site Filter", "Show the Dig Site filter.")}
              ${switchMarkup("archaeology-artefact-toggle", "Show Artefacts", "Show damaged artefacts.")}
            </div>
            <div class="settings-section">
              <div class="settings-section-title">MISC.</div>
              ${switchMarkup("hide-unknown-section-toggle", "Hide Uncategorized Items", "Hide Uncategorized items.")}
            </div>
          </section>
          <section class="settings-page" data-settings-page="data" hidden>
            <div class="settings-section">
              <div class="settings-section-title">BACKUP</div>
              <div class="settings-data-row">
                <button class="export" type="button">Export</button>
                <label class="import-label">Import<input class="import" type="file" accept=".json"></label>
              </div>
            </div>
            <div class="settings-section">
              <div class="settings-section-title">DATA</div>
              <label class="settings-field settings-inline-field">
                <span class="settings-field-label">Keep Daily History:</span>
                <select class="settings-history-days">
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                  <option value="forever">Forever</option>
                </select>
              </label>
              <div class="settings-data-actions">
                <button class="export-session-csv" type="button">Export Session CSV</button>
                <button class="clear-session" type="button">Clear Session History</button>
              </div>
            </div>
          </section>
          <section class="settings-page settings-session-page" data-settings-page="session" hidden>
            <div class="settings-session-host"></div>
          </section>
      </div>
      </div>
      <div class="settings-bottom-area">
        <div class="settings-bottom-links">
          <button class="settings-version-label settings-patch-notes" type="button" title="Show Patch Notes"></button>
        </div>
      </div>
    </div>
  `;
}

// Build a labeled switch whose state is populated during refresh.
function switchMarkup(
  className: string,
  label: string,
  description: string,
): string {
  return `
    <label class="settings-switch-row ${className}">
      <span class="settings-switch-label">
        <span class="settings-setting-label">${label}</span>
      </span>
      <input type="checkbox">
      <span class="settings-info-icon" role="img" aria-label="${description}" title="${description}">?</span>
      <span class="settings-switch" aria-hidden="true"></span>
    </label>
  `;
}

// Build visibility controls for the skills offered in Settings.
function trackedSkillsMarkup(): string {
  const skills: ReadonlyArray<{
    skill: TrackableSkill;
    label: string;
    icon: string;
  }> = [
    { skill: "mining", label: "Mining", icon: "mining.png" },
    { skill: "woodcutting", label: "Woodcutting", icon: "woodcutting.png" },
    { skill: "fishing", label: "Fishing", icon: "fishing.png" },
    { skill: "farming", label: "Farming", icon: "farming.png" },
    { skill: "archaeology", label: "Archaeology", icon: "archaeology.png" },
    { skill: "invention", label: "Invention", icon: "invention.png" },
    { skill: "divination", label: "Divination", icon: "divination.png" },
    { skill: "hunter", label: "Hunter", icon: "hunter.png" },
    { skill: "seren", label: "Seren Spirit", icon: "seren.png" },
    { skill: "fire", label: "Forge Phoenix / Fire Spirit", icon: "fire.png" },
  ];

  return skills
  .map(({ skill, label, icon }) => {
    const iconUrl = new URL(`./icons/${icon}`, window.location.href).href;

    return `<label class="settings-tracked-skill" title="${label}">
      <input
        type="checkbox"
        data-skill="${skill}"
        aria-label="Show ${label}"
      >
      <img src="${iconUrl}" alt="">
    </label>`;
  })
  .join("");
}
