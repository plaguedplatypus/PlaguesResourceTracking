// Manage chat discovery and isolate OCR state between selected boxes.
import * as a1lib from "alt1/base";
import LocalChatBoxReader from "./LocalChatBoxReader";
import { getChatTime } from "../tracking/processedMessages";
import type { ChatPosition } from "./chatTypes";

export { ChatPosition };

export default class ChatReader {
  private readonly reader = new LocalChatBoxReader();
  private findErrorReported = false;
  private initialPending: string | null = null;

  // Expose the detected boxes and the current selection.
  get pos(): ChatPosition | null {
    return this.reader.pos as ChatPosition | null;
  }

  // Keep the detected boxes but discard alignment and partial messages from the old box.
  selectBox(index: number): boolean {
    const position = this.reader.pos;
    const box = position?.boxes[index];
    if (!position || !box || box === position.mainbox) return false;
    this.resetReading();
    position.mainbox = box;
    return true;
  }

  // Report the detected size once the selected box has readable text.
  get selectedFontName(): string | null {
    return this.reader.font?.name ?? null;
  }

  // Rediscover available boxes from the current game capture.
  find(): ChatPosition | null {
    if (typeof window === "undefined" || !window.alt1) return null;
    a1lib.resetEnvironment();
    this.reader.pos = null;
    this.resetReading();
    try {
      const position = this.reader.find() as ChatPosition | null;
      this.findErrorReported = false;
      return position;
    } catch (error) {
      if (!this.findErrorReported) {
        console.warn("Chatbox discovery failed", error);
        this.findErrorReported = true;
      }
      return null;
    }
  }

  // Return complete tracker messages from the selected box.
  read() {
    const firstRead = !this.reader.font;
    const pending = this.initialPending;
    const messages = this.reader.readTracker();
    if (!firstRead && !pending) return messages;

    // The final visible message may be completed by the following read.
    if (firstRead) this.initialPending = this.reader.pendingTimestamp;
    else if (messages.length || this.reader.pendingTimestamp !== pending) this.initialPending = null;
    const now = Date.now();
    return messages.filter(({ text }, index) => {
      const recovered = firstRead || (index === 0 && pending && text.startsWith(pending));
      return !recovered || getChatTime(text, now) !== null;
    });
  }

  // Start with fresh font detection, overlap and multiline state.
  private resetReading() {
    this.initialPending = null;
    this.reader.font = null;
    this.reader.overlaplines = [];
    this.reader.lastTimestamp = -1;
    this.reader.lastTimestampUpdate = 0;
    this.reader.addedLastread = false;
    this.reader.lastReadBuffer = null;
    this.reader.resetTrackerState();
  }
}
