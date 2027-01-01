// Define saved activity and item snapshots shared by sessions and history.
export type ItemUpdate = {
  item: string;
  amount: number;
  skill?: string;
  source?: string;
  storageId?: string;
  passive?: boolean;
};

export type Item = {
  count: number;
  // Older history only recorded the active time of the whole session.
  activeMs?: number;
  lastUpdated: number;
  displayName: string;
  skill?: string;
  source?: string;
};

export type RunItem = Item & {
  interval?: { startedAt: number; passive: boolean };
};

export type Summary = {
  activeMs: number;
  items: Record<string, Item>;
};

export type Run = {
  startedAt: number;
  lastGainAt: number;
  seenAt?: number;
  activeMs: number;
  items: Record<string, RunItem>;
  endedAt?: number;
};

export type Activity = {
  version: 2;
  days: Record<string, Summary>;
  run?: Run;
  lastRun?: Run;
};
