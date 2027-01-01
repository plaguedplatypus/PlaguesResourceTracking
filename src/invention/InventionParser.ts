// Parse disassembly lists and incidental Invention rewards into tracker updates.
import { getComponentTier, isKnownMaterial,	MaterialSuffix, } from "./components";
import { getMaterialsPayload, isIgnoredMessage, isMaterialsGainedMessage, } from "../tracking/trackerMessages";

type MaterialUpdate = {
	item: string;
	amount: number;
	skill: "invention";
	passive?: boolean;
	colorClass?: string;
	source?: string;
};

type ParseResult = {
	updates: MaterialUpdate[];
};

type Material = {
	item: string;
	amount: number;
	root: string;
	suffix: MaterialSuffix | null;
};

// Distinguish incidental component rewards from active disassembly.
export function processInventionMaterials(
	rawLine: string
): ParseResult | null {
	const cleanLine = normalizeInventionMessage(rawLine);
	if (isIgnoredMessage(cleanLine)) return null;
	const scavengingMatch = cleanLine.match(/^Your Scavenging perk adds:\s*(.+)$/i);
	if (scavengingMatch) {
		const scavengingMaterial = parseExplicitEntry(scavengingMatch[1]);
		return scavengingMaterial ? passiveMaterial(scavengingMaterial) : null;
	}

	const leagueMaterialMatch = cleanLine.match(
		/^Your Leagues? Scavenging perk finds:?\s*(.+)$/i
	);
	if (leagueMaterialMatch) {
		const leagueMaterial = parseLeagueEntry(leagueMaterialMatch[1]);
		return leagueMaterial ? passiveMaterial(leagueMaterial) : null;
	}

	const receivedMaterial = parseReceived(cleanLine);
	if (receivedMaterial) {
		return passiveMaterial(receivedMaterial);
	}

	const materialText = getMaterialsPayload(cleanLine);

	if (materialText !== null && /,\s*$/.test(materialText)) {
		return null;
	}

	const entries = materialText !== null
		? materialText
			.split(",")
			.map(parseExplicitEntry)
			.filter((entry): entry is Material => entry !== null)
		: [parseExplicitEntry(cleanLine)].filter(
			(entry): entry is Material => entry !== null
		);

	if (entries.length === 0) return null;

	return buildParseResult(entries);
}

// Recognize potential Invention lines before requiring a complete material entry.
export function couldStartInventionMessage(text: string): boolean {
	const cleanLine = normalizeInventionMessage(text);
	if (isIgnoredMessage(cleanLine)) return false;
	return (
		isMaterialsGainedMessage(cleanLine) ||
		/^Your Scavenging perk adds:/i.test(cleanLine) ||
		/^Your Leagues? Scavenging perk finds:?/i.test(cleanLine) ||
		/^You receive\b/i.test(cleanLine) ||
		/^[1-9][\d,]*\s+x\s+\S/i.test(cleanLine)
	);
}

// A bonus component gain does not indicate that the player started disassembling.
function passiveMaterial(material: Material): ParseResult {
	return { updates: [{ ...toUpdate(material), passive: true }] };
}

// Convert disassembly entries into a single group of item gains.
function buildParseResult(
	entries: Material[]
): ParseResult {
	return {
		updates: entries.map(toUpdate),
	};
}

// Parse a received quantity and material name, accepting thousands separators.
function parseReceived(
	text: string
): Material | null {
	const match = text.match(
		/^You receive\s+((?:[1-9]\d{0,2}(?:,\d{3})+)|(?:[1-9]\d*))\s+(.+?)\.?$/i
	);
	if (!match) return null;

	return parseEntry(
		match[1].replace(/,/g, ""),
		match[2]
	);
}

// Require a quantity, an x separator and a complete material name.
function parseExplicitEntry(
	text: string
): Material | null {
	const match = text
		.trim()
		.replace(/\.$/, "")
		.match(/^([1-9]\d*)\s+x\s+(.+)$/i);

	if (!match) return null;

	return parseEntry(match[1], match[2]);
}

// Accept a recognized material at the start of a League reward even when more text follows.
function parseLeagueEntry(text: string): Material | null {
	const explicitEntry = parseExplicitEntry(text);
	if (explicitEntry) return explicitEntry;

	const match = text.trim().match(
		/^([1-9]\d*)\s+x\s+((?:junk)|(?:[a-z]+(?:-[a-z]+)?)\s+(?:parts|components))\b/i
	);
	if (!match) return null;

	return parseEntry(match[1], match[2]);
}

// Validate a positive whole quantity and resolve Junk or a known material and suffix.
function parseEntry(
	amountText: string,
	materialText: string
): Material | null {
	const amount = Number(amountText);
	if (
		!Number.isSafeInteger(amount) ||
		amount <= 0
	) {
		return null;
	}
	const material = materialText.trim().toLowerCase();

	if (material === "junk") {
		return { item: "junk", amount, root: "junk", suffix: null };
	}

	const nameMatch = material.match(
		/^([a-z]+(?:-[a-z]+)?)\s+(parts|components)$/
	);
	if (!nameMatch) return null;

	const root = nameMatch[1];
	const suffix = nameMatch[2] as MaterialSuffix;
	if (!isKnownMaterial(root, suffix)) return null;

	return {
		item: `${root} ${suffix}`,
		amount,
		root,
		suffix,
	};
}

// Let the OCR reader score candidate lines using the same validation as the parser.
export function isExplicitMaterialEntry(text: string): boolean {
	return parseExplicitEntry(text) !== null;
}

// Assign the source and display color used by the Invention filters.
function toUpdate(
	entry: Material
): MaterialUpdate {
	const componentTier =
		entry.suffix === "components"
			? getComponentTier(entry.root)
			: null;

	return {
		item: entry.item,
		amount: entry.amount,
		skill: "invention",
		colorClass: componentTier
			? `${componentTier}-component`
			: undefined,
		source: componentTier
			? `${componentTier}-components`
			: "invention",
	};
}

// Collapse OCR spacing while keeping commas between material entries.
function normalizeInventionMessage(text: string): string {
	return text
		.replace(/\s+/g, " ")
		.replace(/\s+,/g, ",")
		.trim();
}
