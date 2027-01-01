// Export and restore tracker saves with the optional versioned session history.
import { getSaveData, normalizeSaveData, saveData } from "./trackerData";
import { applySavedSettings } from "./trackerSettings";
import { getActivityExport, getHistoryDays, importActivity, setHistoryDays } from "./session/sessionTracker";

// Download a snapshot of the tracker and session in the existing JSON format.
export function exportData() {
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

// Apply imported preferences only after the save and its history have been restored.
export function importData(file: File, restored: () => void, showMessage: (text: string) => void) {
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
      applySavedSettings(data);
      restored();
    } catch {
      showMessage("Import failed.");
    }
  };

  reader.readAsText(file);
}
