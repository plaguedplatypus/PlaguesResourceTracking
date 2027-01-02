// Keep releases newest first so the tracker version and patch notes agree.
type ReleaseNote = {
	version: string;
	title?: string;
	items: string[];
};

const releaseHistory: ReleaseNote[] = [
	{
		version: "v1.21",
		title: "Incandescent energy inventory tracking",
		items: [
			"Experimental Divination tracking counts increases in your visible Incandescent energy stack. The coin pouch can stay hidden.",
			"Smaller stacks are recognized, and tracking continues when the stack icon changes in the same slot.",
			"Keep the stack below 100K. After a move, an unreadable count or an abbreviated stack, the next exact count sets a new starting point.",
			"Any visible increase can count, including withdrawals. Other Divination items still require manual updates.",
		],
	},
	{
		version: "v1.20",
		title: "Tracker maintenance",
		items: [
			"Reorganized tracking, session calculations and display controls to make future updates easier to maintain.",
			"Your saved items, goals, settings and session history carry over automatically. Tracking rules and controls stay the same.",
		],
	},
	{
		version: "v1.19",
		title: "Chat recovery and consistent prices",
		items: [
			"Reopening the tracker recovers recent gains still visible in chat and skips previously counted messages.",
			"Recovered gains use their original chat times for gathering rates and goal estimates. Keep chat timestamps enabled.",
			"The item editor, Session, Daily History and CSV exports use the same GE prices, refreshed after 24 hours.",
			"Switching chatboxes redetects the font and clears unfinished lines from the previous box.",
			"Fixed chat capture near the left edge of the game window.",
		],
	},
	{
		version: "v1.18",
		title: "Tracker and session performance",
		items: [
			"Gains from each chat scan are saved together. Each item keeps its own gathering timer.",
			"Session tables update values in place and skip unnecessary refreshes when hidden or idle.",
			"Price updates no longer rebuild the item list while you're editing a count or goal.",
		],
	},
	{
		version: "v1.17",
		title: "Item rates and goal estimates",
		items: [
			"Open an item to see its hourly rate based on time spent gathering that item this session.",
			"Gathering timers run independently. Each pauses 30 seconds after you last gathered that item.",
			"Session and daily Per/hr and GP/hr use each item's gathering time. Total GP/hr still uses overall active time.",
			"Set a goal to see how much longer you need to gather that item at its current rate.",
			"Seren spirits and other passive rewards no longer interrupt gathering time or reset the 30-second idle timer.",
			"Fixed chat detection and missed resource messages at 10pt, 12pt, 14pt and 16pt on 1440p displays.",
			"Fixed skipped messages at the top of the chatbox and misread fishing urn notices at 16pt.",
		],
	},
	{
		version: "v1.16",
		title: "Session Tracking - 9/30/26",
		items: [
			"Updated the Session tracker.",
			"View up to 7 days of Session history.",
			"Export a 7-Day CSV.",
		],
	},
	{
		version: "v1.15",
		title: "Havenhythe II - 9/28/26",
		items: [
			"Added new items from Havenhythe part II zones."
		],
	},
	{
		version: "v1.14",
		title: "Item Display - 9/26/26",
		items: [
			"Item view can be switched from 'Card' to 'List' modes."
		],
	},
	{
		version: "v1.13",
		title: "Divination/Hunter - 9/24/26",
		items: [
			"Can now edit counts by selecting an item and clicking the edit icon next to the counts.",
			"Added Divination category. Fully manual tracking.",
			"Added Hunter category. Fully manual tracking.",
		],
	},
	{
		version: "v1.12",
		title: "Runescape UI Update - 9/21/26",
		items: [
			"Fixed dialog reader not capturing after latest Runescape UI update.",
		],
	},
	{
		version: "v1.11",
		title: "The Tracker Update",
		items: [
			"Farming Tracking is here, toggle it in the settings.",
			"Can now Toggle Tracked Resources and Events ON/OFF in the settings.",
			"Can now reset counts per tab without clearing the tracker.",
			"Added a Dig Site filter to Archaeology.",
			"Added a [+] button to Invention Tracker to add components.",
		],
	},
	{
		version: "v1.10",
		title: "Minor Update",
		items: [
			"Minor update: Added Leagues relics to the tracker.",
		],
	},
	{
		version: "v1.9",
		title: "UI Updates",
		items: [
			"Updated the tracker UI.",
			"Added a setting for scaling the tracker rows.",
			"Added a setting to change the position of item counts- left or right.",
			"Added a setting to toggle off/on the All-Tab item icons.",
		],
	},
	{
		version: "v1.8",
		title: "Compact Components",
		items: [
			"Added option to shorten Invention component/part names.",
			"Improved compact tracker spacing and item-name readability.",
			"Removed the app's minimum width and height limits for more flexible resizing.",
		],
	},
	{
		version: "v1.7",
		title: "Forged in fire",
		items: [
			"Added tracking for Forge Phoenix/Fire Spirits, they will appear in the Spirits tab.",
			"Added tracking for Auto Disassembler messages.",
			"Added Session Button on main Tracker window.",
			"Added Mini-Settings Button in compact mode.",
			"Moved the Fishing 'Sign of the Porter' toggle to the settings menu.",
			"Notes:",
			"Resource Tracker currently only supports chat sizes 10pt-16pt.",
		],
	},
	{
		version: "v1.6-2",
		title: "Component Wrapping",
		items: [
			"Fixed some wrapped line issues for components/parts.",
			"'E' components should still be captured when split between lines.",
			"Junk will now appear in 'Common Components'.",
			"Select 'Find Chat' in settings after changing font sizes.",
		],
	},
	{
		version: "v1.6",
		title: "Component Font Size",
		items: [
			"Fixed some components not being seen at different font sizes.",
			"Select 'Find Chat' in settings after changing font sizes.",
		],
	},
	{
		version: "v1.5",
		title: "Disassembling Fix",
		items: [
			"Fixed tracking disassembled components that appear on a new line.",
		],
	},
	{
		version: "v1.4",
		title: "Damaged Artefact tracking",
		items: [
			"Damaged Artefact tracking is now more robust.",
		],
	},
	{
		version: "v1.3",
		title: "Compact mode",
		items: [
			"Added a compact mode for the tracking window.",
		],
	},
	{
		version: "v1.2",
		title: "Damaged Artefact tracking",
		items: [
			"Now tracking damaged artefact dialog boxes.",
		],
	},
	{
		version: "v1.1",
		title: "Invention update",
		items: [
			"Now tracking invention components.",
		],
	},
	{
		version: "v1.0",
		title: "Initial Release",
		items: [
			"Initial release.",
		],
	},
];

// Return the release that supplies the displayed version, or null for an empty history.
export function latestReleaseNote(): ReleaseNote | null {
	return releaseHistory[0] || null;
}

// Provide the full history in display order for the patch notes dialog.
export function allReleaseNotes(): ReleaseNote[] {
	return releaseHistory;
}

const latest = latestReleaseNote();

export const trackerVersion = latest?.version || "v0.0.0";
