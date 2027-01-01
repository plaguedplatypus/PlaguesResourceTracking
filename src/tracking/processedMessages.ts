// Filter OCR repeats in memory and keep a bounded record of counted gains with tracker saves.
const recentMessageLimit = 100;
const recentMessages: string[] = [];
const seenMessages = new Set<string>();
const leadingTimestampRegex =
  /^\[\s*(\d{2})\s*:\s*(\d{2})\s*:\s*(\d{2})\s*\]/;

// Ignore exact repeats and clipped copies of previously read lines.
export function hasSeenMessage(chatLine: string): boolean {
  const message = chatLine.trim();
  if (seenMessages.has(message)) return true;

  const timestamp = getLeadingTimestamp(message);
  if (!timestamp) return false;

  return recentMessages.some((processed) =>
    processed.length > message.length &&
    getLeadingTimestamp(processed) === timestamp &&
    processed.startsWith(message)
  );
}

// Keep non-gain lines only in the live reader's short overlap history.
export function markSeenMessage(chatLine: string): void {
  const message = chatLine.trim();
  if (!message || seenMessages.has(message)) return;

  recentMessages.push(message);
  seenMessages.add(message);
  if (recentMessages.length > recentMessageLimit) {
    const oldMessage = recentMessages.shift()!;
    seenMessages.delete(oldMessage);
  }
}

// Normalize spacing around timestamp digits for partial line comparisons.
function getLeadingTimestamp(chatLine: string): string | null {
  const match = chatLine.match(leadingTimestampRegex);
  return match ? `${match[1]}:${match[2]}:${match[3]}` : null;
}

// Chat has no date. Beyond half a day, yesterday and a future OCR error are ambiguous.
const recoveryWindowMs = 12 * 60 * 60 * 1000;
const savedGainLimit = 512;
export type ChatHistory = {
  through: number;
  recent: [timestamp: number, fingerprint: number][];
};

// Accept only bounded, dated gain records from local storage or an imported save.
export function readChatHistory(value: unknown): ChatHistory | undefined {
  if (!value || typeof value !== "object") return;
  const { through, recent } = value as ChatHistory;
  const now = Date.now();
  if (!Number.isSafeInteger(through) || through < 0 || through > now || !Array.isArray(recent)) return;
  if (recent.length > savedGainLimit || !recent.every(entry =>
    Array.isArray(entry) && entry.length === 2 &&
    Number.isSafeInteger(entry[0]) && entry[0] >= 0 && entry[0] <= now &&
    Number.isSafeInteger(entry[1]))) return;
  return { through, recent };
}

// Resolve the local chat clock against capture time, including the previous calendar day.
export function getChatTime(line: string, capturedAt: number): number | null {
  const match = line.match(leadingTimestampRegex);
  if (!match) return null;
  const [, hour, minute, second] = match.map(Number);
  if (hour > 23 || minute > 59 || second > 59) return null;
  const date = new Date(capturedAt);
  date.setHours(hour, minute, second, 0);
  if (date.getTime() > capturedAt) date.setDate(date.getDate() - 1);
  if (date.getHours() !== hour || capturedAt - date.getTime() > recoveryWindowMs) return null;
  return date.getTime();
}

// Store a compact identifier for the recognized line without saving chat text.
function fingerprint(line: string): number {
  let hash = 0;
  for (let i = 0; i < line.length; i++) hash = (Math.imul(hash, 31) + line.charCodeAt(i)) | 0;
  return hash;
}

// Retain distinct gains in the same second. Older evicted seconds stay closed to replay.
export function rememberGain(history: ChatHistory, line: string, timestamp: number): boolean {
  if (timestamp <= history.through) return false;
  const key = fingerprint(line.trim());
  if (history.recent.some(([time, id]) => time === timestamp && id === key)) return false;
  if (history.recent.length >= savedGainLimit) {
    history.through = Math.min(...history.recent.map(([time]) => time));
    history.recent = history.recent.filter(([time]) => time > history.through);
    if (timestamp <= history.through) return false;
  }
  history.recent.push([timestamp, key]);
  return true;
}
