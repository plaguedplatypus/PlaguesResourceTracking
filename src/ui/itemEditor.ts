// Manage editor drafts, keyboard actions and the single live price and rate timer.
import { getSaveData, saveData, type TrackedItem, type InternalSkillType } from "../trackerData";
import { getPrice, getCachedPrice } from "../pricing/gePrices";
import { getCurrentItemRate } from "../session/sessionTracker";
import { goalSeconds } from "../session/rates";
import { formatElapsed, formatGp, formatPerHour } from "../session/formatting";

type InputDraft = {
  item: string;
  value: string;
  focused: boolean;
};

// Bind delegated row events once and retain draft state across list rebuilds.
export function createItemEditor(
  tracker: HTMLElement,
  render: () => void,
  showMessage: (text: string) => void,
  itemRemoved: (skill?: InternalSkillType) => void,
) {
  let openSettingsItem: string | null = null;
  let itemRateTimer: number | undefined;
  let goalDraft: InputDraft | null = null;
  let countEditItem: string | null = null;
  let countDraft: InputDraft | null = null;
  // Preserve the open goal input and its focus before replacing the item rows.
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

  // Restore the goal draft only to its original item.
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

  // Remember the unsaved count and focus state while its row is still mounted.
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

  // Restore the count input after a redraw without stealing focus from other controls.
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

  // Reapply pending edits once the new item rows exist.
  function restoreDrafts() {
    restoreGoalDraft();
    restoreCountDraft();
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

    // Refresh the open row's rates and value while its controls are still mounted.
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

  // Toggle one item's editor and discard edits from the previous selection.
  function toggleSettings(item: string) {
    const data = getSaveData();
    if (!data.items[item]) return;
    goalDraft = null;
    countEditItem = null;
    countDraft = null;
    openSettingsItem = openSettingsItem === item ? null : item;

    render();
  }

  // Remove the saved goal and its draft while keeping the item count.
  function clearGoal(item: string) {
    const data = getSaveData();
    if (!data.items[item]) return;

    data.items[item].goal = null;
    goalDraft = null;

    saveData(data);
    render();
  }

  // Clear a blank goal or save a positive goal and redraw the list.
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

  // Zero the tracker count and discard any pending count edit, preserving the goal.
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

  // Begin editing the open item's count using its latest saved value.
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

  // Save a nonnegative whole count without recording a session gain.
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

  // Remove the saved item and its drafts, then notify the skill menu.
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
    itemRemoved(skill);
    render();
  }

  // Delegate row actions to the tracker so listeners survive list redraws.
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

  // Discard the count draft while leaving goal editing available.
  function cancelCount() {
    countEditItem = null;
    countDraft = null;
  }

  // Drop both drafts without changing the selected item.
  function clearDrafts() {
    goalDraft = null;
    cancelCount();
  }

  // Clear the selection and all unsaved fields.
  function close() {
    clearDrafts();
    openSettingsItem = null;
  }

  // Capture edits and stop the rate timer before its row is replaced.
  function beforeRender() {
    captureGoalDraft();
    captureCountDraft();
    window.clearInterval(itemRateTimer);
    itemRateTimer = undefined;
  }

  return {
    beforeRender, restoreDrafts, showItemRate, clearDrafts, cancelCount, close,
    // Check whether this row should show its editor.
    isOpen: (item: string) => openSettingsItem === item,
    // Check whether this row should render an editable count.
    editingCount: (item: string) => countEditItem === item,
    // Prefer the matching draft, including an intentionally empty input.
    goalValue: (item: string, goal: number | null) =>
      goalDraft?.item === item ? goalDraft.value : goal?.toString() || "",
  };
}
