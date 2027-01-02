// Watch one visible inventory stack independently of chat and dialog discovery.
import * as a1lib from "alt1/base";
import { createPollTransaction, type GainsChanged } from "../tracking/resourceTracker";
import { findStack, readStack } from "./energyStack";

declare function require(moduleName: `./incandescent${string}.data.png`): Promise<ImageData>;
const images = a1lib.webpackImages({
  large: require("./incandescent.data.png"),
  medium: require("./incandescentMedium.data.png"),
  small: require("./incandescentSmall.data.png"),
  tiny: require("./incandescentTiny.data.png"),
});
const discoveryMs = 3000;
const pollMs = 600;

// The baseline belongs to one uninterrupted view of the stack and is never saved.
export function createEnergyPoll(onChanged: GainsChanged) {
  let icons: ImageData[] | undefined;
  let area: a1lib.RectLike | null = null;
  let previous: number | null = null;
  let timer: number | undefined;

  // Discard both coordinates and quantity when the inventory moves or closes.
  function reset() {
    area = null;
    previous = null;
  }

  // Discover occasionally, then capture only the icon and digits at the known position.
  function readGain(): number {
    if (!images.loaded || !alt1.rsWidth || !alt1.rsHeight) {
      reset();
      return 0;
    }
    icons ??= Object.values(images.raw);
    if (!area) {
      const found = findStack(a1lib.captureHoldFullRs(), icons);
      if (found) {
        area = found.area;
        previous = found.quantity;
      }
      return 0;
    }
    if (area.x + area.width > alt1.rsWidth || area.y + area.height > alt1.rsHeight) {
      reset();
      return 0;
    }
    const image = a1lib.capture(area);
    const stack = image && readStack(image, icons);
    if (!stack) {
      reset();
      return 0;
    }

    // A decrease sets a lower baseline. An abbreviated or obscured count breaks continuity.
    const current = stack.quantity;
    const gain = current !== null && previous !== null ? Math.max(0, current - previous) : 0;
    previous = current;
    return gain;
  }

  // Send only observed increases through the same transaction as other automatic gains.
  function poll() {
    let amount: number;
    try {
      amount = readGain();
    } catch (error) {
      reset();
      if (!(error instanceof a1lib.Alt1Error)) throw error;
      amount = 0;
    }
    timer = window.setTimeout(poll, area ? pollMs : discoveryMs);
    if (!amount) return;

    const transaction = createPollTransaction(onChanged);
    transaction.increment([{ item: "incandescent energy", skill: "divination", source: "energy", amount }]);
    transaction.commit();
  }

  return {
    // Delay initial discovery until the app has initialized its Alt1 access.
    start() {
      if (window.alt1 && timer === undefined) timer = window.setTimeout(poll, pollMs);
    },
    // A later start must establish a fresh baseline even if the slot is unchanged.
    stop() {
      window.clearTimeout(timer);
      timer = undefined;
      reset();
    },
  };
}
