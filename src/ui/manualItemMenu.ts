// Build manual-add menus without recording an automatic gathering event.
import { getSaveData, saveData, type SaveData } from "../trackerData";
import { getInventionOption } from "../invention/components";
import { getOptions as getDivinationOptions } from "../tracking/divination";
import { getOptions as getHunterOptions, groups as hunterGroups } from "../tracking/hunter";
import type { InventionFilter } from "./itemList";
import { titleCase } from "./itemLabels";

type ManualSkill = "invention" | "divination" | "hunter";
type Option = { item: string; source: string; colorClass?: string };

// Keep skill-specific filters, group names and source identifiers from each catalog.
function available(skill: ManualSkill, data: SaveData, filter: InventionFilter): Option[] {
  if (skill === "invention") {
    return getInventionOption().filter(option =>
      (filter === "all" || option.filter === filter) &&
      !data.items[option.item]);
  }
  const tracked = new Set(Object.keys(data.items).map(item => item.toLowerCase()));
  const options = skill === "hunter" ? getHunterOptions() : getDivinationOptions();
  return options.filter(option => !tracked.has(option.item))
    .map(option => ({ ...option, source: option.group }));
}

// Shift the menu inside the tracker when its right edge would be clipped.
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

// Each menu owns its open state and delegated buttons for the app lifetime.
export function createManualMenu(
  skill: ManualSkill,
  render: () => void,
  currentFilter: () => InventionFilter = () => "all",
) {
  const toggle = document.querySelector<HTMLButtonElement>("." + skill + "-add-button")!;
  const menu = document.querySelector<HTMLElement>("." + skill + "-add-menu")!;
  const invention = skill === "invention";
  const label = titleCase(skill);
  const groups = skill === "hunter" ? hunterGroups : [
    { group: "energy", label: "Energy" },
    { group: "chronicles", label: "Chronicles" },
  ];
  let open = false;

  // Add a button carrying the original item key for the menu click handler.
  function appendOption(option: Option) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = skill + "-add-option";
    const color = option.colorClass || (invention ? "invention-part-option" : "");
    if (color) button.className += " " + color;
    button.dataset[invention ? "material" : "item"] = option.item;
    button.textContent = titleCase(option.item);
    menu.append(button);
  }

  // Rebuild the remaining choices and disable the menu when none are available.
  function update() {
    const options = available(skill, getSaveData(), currentFilter());
    menu.replaceChildren();
    if (invention) {
      options.forEach(appendOption);
    } else {
      for (const group of groups) {
        const members = options.filter(option => option.source === group.group);
        if (!members.length) continue;
        const heading = document.createElement("div");
        heading.className = skill + "-add-group";
        heading.textContent = group.label;
        menu.append(heading);
        members.forEach(appendOption);
      }
    }
    const all = document.createElement("button");
    all.className = skill + "-add-all-option";
    all.type = "button";
    all.dataset.action = "add-all";
    all.textContent = "Add All";
    menu.append(all);
    menu.hidden = !open;
    toggle.disabled = options.length === 0;
    toggle.title = toggle.disabled
      ? invention ? "All materials in this filter are already tracked" : `All ${label} items are already tracked`
      : invention ? "Add an Invention material" : `Add a ${label} item`;
    positionAddMenu(menu);
  }

  toggle.addEventListener("click", () => {
    if (toggle.disabled) return;
    open = !open;
    update();
  });
  menu.addEventListener("click", event => {
    const button = (event.target as HTMLElement).closest("button");
    if (!button) return;
    const data = getSaveData();
    const selected = button.dataset.material ?? button.dataset.item;
    let added = false;
    for (const option of available(skill, data, currentFilter())) {
      if (button.dataset.action !== "add-all" && selected !== option.item) continue;
      data.items[option.item] = {
        count: 0, goal: null, skill, source: option.source,
        ...(invention ? { colorClass: option.colorClass } : {}),
      };
      added = true;
    }
    if (added) {
      saveData(data);
      open = false;
    }
    update();
    if (added) render();
  });
  return {
    update,
    // Reposition the menu after layout changes.
    position: () => positionAddMenu(menu),
    // Clear the open state and refresh the available choices.
    close() {
      open = false;
      update();
    },
  };
}
