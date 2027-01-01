// Share material names and component tiers between Invention parsing and manual selection.
export type ComponentTier = "ancient" | "rare" | "uncommon";
export type MaterialSuffix = "parts" | "components";
export type InventionMaterialFilter = ComponentTier | "common";

export type InventionOption = {
	item: string;
	filter: InventionMaterialFilter;
	source: string;
	colorClass?: string;
};

const ancientComponents = new Set([
	"classic",
	"historic",
	"timeworn",
	"vintage",
]);

const rareComponents = new Set([
	"armadyl",
	"ascended",
	"avernic",
	"bandos",
	"brassican",
	"clockwork",
	"corporeal",
	"culinary",
	"cywir",
	"dragonfire",
	"ecliptic",
	"explosive",
	"faceted",
	"fortunate",
	"fungal",
	"harnessed",
	"ilujankan",
	"knightly",
	"manufactured",
	"noxious",
	"oceanic",
	"pestiferous",
	"resilient",
	"rumbling",
	"saradomin",
	"seren",
	"shadow",
	"shifting",
	"silent",
	"third-age",
	"undead",
	"zamorak",
	"zaros",
]);

const uncommonComponents = new Set([
	"dextrous",
	"direct",
	"enhancing",
	"ethereal",
	"evasive",
	"healthy",
	"heavy",
	"imbued",
	"light",
	"living",
	"offcut",
	"pious",
	"powerful",
	"precious",
	"precise",
	"protective",
	"refined",
	"sharp",
	"strong",
	"stunning",
	"subtle",
	"swift",
	"variable",
]);

const parts = new Set([
	"base",
	"blade",
	"clear",
	"connector",
	"cover",
	"crafted",
	"crystal",
	"deflecting",
	"delicate",
	"flexible",
	"head",
	"insulated",
	"magic",
	"metallic",
	"organic",
	"padded",
	"plated",
	"simple",
	"smooth",
	"spiked",
	"spiritual",
	"stave",
	"tensile",
	"variable",
]);

const componentTiers: ReadonlyArray<
	readonly [ComponentTier, ReadonlySet<string>]
> = [
	["ancient", ancientComponents],
	["rare", rareComponents],
	["uncommon", uncommonComponents],
];

const inventionMaterialOptions: readonly InventionOption[] = componentTiers.reduce<
	InventionOption[]
>(
	(options, [tier, roots]) =>
		options.concat(
			Array.from(roots, (root) => ({
				item: `${root} components`,
				filter: tier,
				source: `${tier}-components`,
				colorClass: `${tier}-component`,
			}))
		),
	[],
).concat([
	...Array.from(parts, (root) => ({
		item: `${root} parts`,
		filter: "common" as const,
		source: "invention",
	})),
]).sort((a, b) => a.item.localeCompare(b.item));

// Return the alphabetized menu entries with their filter and source metadata.
export function getInventionOption(): readonly InventionOption[] {
	return inventionMaterialOptions;
}

// Look up a part name without its parts suffix.
function isKnownPart(root: string): boolean {
	return parts.has(root.toLowerCase());
}

// Search all component tiers for a case-insensitive root name.
function isKnownComponent(root: string): boolean {
	const normalized = root.toLowerCase();
	return componentTiers.some(([, roots]) => roots.has(normalized));
}

// Check the catalog matching the suffix so a part cannot be mistaken for a component.
export function isKnownMaterial(
	root: string,
	suffix: MaterialSuffix
): boolean {
	return suffix === "parts"
		? isKnownPart(root)
		: isKnownComponent(root);
}

// Return the component's filter tier, or null for an unknown root.
export function getComponentTier(
	root: string
): ComponentTier | null {
	const normalized = root.toLowerCase();
	return (
		componentTiers.find(([, roots]) => roots.has(normalized))?.[0] ??
		null
	);
}
