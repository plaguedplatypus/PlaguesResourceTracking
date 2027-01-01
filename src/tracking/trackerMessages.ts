// Share message boundaries and exclusions between chat reconstruction and skill parsers.
export type SpiritRewardSource = "seren-spirit" | "Forge/Fire Spirit";

type SpiritRewardHeader = {
  pattern: RegExp;
  prefix: RegExp;
  source: SpiritRewardSource;
};

const materialsGainedPattern = /^Materials gained:\s*/i;

export const spiritRewardHeaders: readonly SpiritRewardHeader[] = [
  {
    pattern: /^The Seren spirit gifts you:\s*(.+)$/i,
    prefix: /^The Seren spirit gifts you:/i,
    source: "seren-spirit",
  },
  {
    pattern: /^The forge phoenix gifts you:\s*(.+)$/i,
    prefix: /^The forge phoenix gifts you:/i,
    source: "Forge/Fire Spirit",
  },
  {
    pattern: /^The fire spirit gifts you:\s*(.+)$/i,
    prefix: /^The fire spirit gifts you:/i,
    source: "Forge/Fire Spirit",
  },
];

// Recognize the materials header even before any entries are readable.
export function isMaterialsGainedMessage(text: string): boolean {
  return materialsGainedPattern.test(text.trim());
}

/** Returns the material payload when a line is a Materials gained message. */
export function getMaterialsPayload(text: string): string | null {
  const match = text.trim().match(/^Materials gained:\s*(.*)$/i);
  return match ? match[1].trim() : null;
}

// Match the announcement prefix so wrapped rewards can be joined before parsing.
export function isSpiritRewardMessage(text: string): boolean {
  return spiritRewardHeaders.some(({ prefix }) => prefix.test(text.trim()));
}

// Exclude notifications that resemble gains but identify no trackable item.
export function isIgnoredMessage(text: string): boolean {
  const cleanLine = text.trim();
  return ignoredMessages.some((pattern) => pattern.test(cleanLine));
}

// Identify skill notifications that can end a wrapped message once punctuated.
export function couldStartSkillMessage(text: string): boolean {
  const cleanLine = text.trim();
  if (isIgnoredMessage(cleanLine)) return false;

  return (
    /^You (?:get|catch|find)\b/i.test(cleanLine) ||
    /^Your (?:Boon of Crondis|Farming skillcape perk|Fortune|imp-souled)\b/i.test(cleanLine) ||
    /^The (?:Seren spirit|forge phoenix|fire spirit) gifts you:/i.test(
      cleanLine,
    ) ||
    /(?:^You transport|sent it|transports your items|Your League relic transports the following item) to your\b/i.test(
      cleanLine,
    )
  );
}

const ignoredMessages: readonly RegExp[] = [
  /^You find some valuables and stuff them into your bag\.?$/i,
  /^You find some treasure hidden in the rock\.?$/i,
];
