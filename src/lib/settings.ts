/**
 * Settings' two groups (08 §3): House — the things in it — and System — what
 * runs it. Every admin screen the round builds has its place here from the
 * start; the ones not built yet say when they arrive.
 */

export interface SettingsItem {
	slug: string;
	label: string;
	group: 'house' | 'system';
	/** Words a search should find it by, beyond its label. */
	words: string;
	/** Static description, where homeCore has nothing live to say. */
	detail: string;
	/** The milestone that builds it, while it isn't built. */
	coming?: { what: string; when: string };
}

export const SETTINGS: SettingsItem[] = [
	{
		slug: 'devices',
		label: 'Devices',
		group: 'house',
		words: 'names rooms',
		detail: 'Names, and which room each is in'
	},
	{
		slug: 'mqtt',
		label: 'Devices over MQTT',
		group: 'house',
		words: 'tasmota shelly zigbee zigbee2mqtt profiles ecosystems topics broker types',
		detail: 'Tasmota, Shelly and Zigbee2MQTT, with no plugin'
	},
	{
		slug: 'rooms',
		label: 'Rooms',
		group: 'house',
		words: 'areas order icons',
		detail: 'Names, order and icons; new rooms'
	},
	{
		slug: 'scenes',
		label: 'Scenes',
		group: 'house',
		words: 'movie bedtime phantom hue lutron home',
		detail: 'Every scene, what provides it, and which are on Home'
	},
	{
		slug: 'rotations',
		label: 'Rotations',
		group: 'house',
		words: 'playlists favorites favourites presets music wled sonos shuffle rotate schedule',
		detail: 'Presets and playlists that change on their own'
	},
	{
		slug: 'modes',
		label: 'Modes',
		group: 'house',
		words: 'solar sunset sunrise offset night day away guests',
		detail: 'Day, night and your own'
	},
	{
		slug: 'helpers',
		label: 'Helpers',
		group: 'house',
		words: 'timers switches counters flags groups thresholds schedules glue',
		detail: 'Timers, switches and counters'
	},
	{
		slug: 'automations',
		label: 'Automations',
		group: 'house',
		words: 'rules triggers conditions actions',
		detail: 'Rules, in words: what each does and when it last ran'
	},
	{
		slug: 'alerts',
		label: 'Alerts',
		group: 'house',
		words: 'rules battery time door',
		detail: 'Time rules: a door open at night'
	},
	{
		slug: 'displays',
		label: 'Displays',
		group: 'house',
		words: 'kiosk tablet panel pin',
		detail: 'Kitchen panels and hall tablets'
	},
	{
		slug: 'asking',
		label: 'Asking first',
		group: 'house',
		words: 'confirm asking ask before',
		detail: 'Which commands ask before they go'
	},
	{
		slug: 'pictures',
		label: 'Pictures',
		group: 'house',
		words: 'photos images videos albums upload delete picture frame',
		detail: 'Your pictures and the household’s'
	},
	{
		slug: 'look',
		label: 'Look',
		group: 'house',
		words: 'theme phone bar palette color colour',
		detail: 'The house’s theme and phone bar'
	},

	{
		slug: 'plugins',
		label: 'Plugins',
		group: 'system',
		words:
			'integrations hue lutron sonos yolink zwave restart install registry catalog updates upgrade',
		detail: 'What connects homeCore to devices'
	},
	{
		slug: 'extensions',
		label: 'Extensions',
		group: 'system',
		words: 'ui drawings rive animated catalog store install upload',
		detail: 'Drawings and cards the looks can choose'
	},
	{
		slug: 'people',
		label: 'People and access',
		group: 'system',
		words: 'users people roles passwords api keys pin access',
		detail: 'Accounts, roles and API keys'
	},
	{
		slug: 'configuration',
		label: 'Configuration',
		group: 'system',
		words:
			'homecore.toml config port broker mqtt location influx logging auth whitelist storage history retention keep days delete prune',
		detail: 'homecore.toml'
	},
	{
		slug: 'notifications',
		label: 'Notifications',
		group: 'system',
		words: 'notify pushover email telegram channels messages',
		detail: 'Where homeCore can send messages'
	},
	{
		slug: 'data',
		label: 'Data and backups',
		group: 'system',
		words: 'backup restore import export calendars data',
		detail: 'Backups, restore, calendars'
	},
	{
		slug: 'logs',
		label: 'Logs',
		group: 'system',
		words: 'log level debug',
		detail: 'Live, from homeCore and its plugins'
	},
	{
		slug: 'events',
		label: 'Events',
		group: 'system',
		words: 'stream mqtt',
		detail: 'Everything the house reports, live'
	},
	{
		slug: 'audit',
		label: 'Audit',
		group: 'system',
		words: 'sign in who changed',
		detail: 'Who changed what, and when'
	},
	{
		slug: 'system',
		label: 'System',
		group: 'system',
		words:
			'version health status uptime storage restart log level maintenance units temperature fahrenheit celsius region timezone zone diagnostics troubleshooting broker deny refuse',
		detail: 'Version, health, storage'
	}
];

export const settingsItem = (slug: string) => SETTINGS.find((s) => s.slug === slug);

/**
 * What someone who isn't an admin needs to open each: the scope its page's
 * changes take (reading, for automations — they can look); missing is
 * admins only.
 */
const NEEDS: Record<string, string> = {
	devices: 'devices:write',
	rooms: 'areas:write',
	scenes: 'scenes:write',
	rotations: 'automations:write',
	modes: 'devices:write',
	helpers: 'devices:write',
	automations: 'automations:read',
	alerts: 'automations:write',
	asking: 'content:write',
	look: 'content:write',
	// Everyone looks after their own pictures (design 15): anyone who reads the house.
	pictures: 'devices:read',
	events: 'devices:read',
	// Looking, for those whose role reads them (observer, operators, editors).
	audit: 'audit:read',
	plugins: 'plugins:read',
	extensions: 'plugins:read',
	// The calendars rules check; backups stay admins'.
	data: 'automations:write'
};

/** Whether this person may open a settings item. */
export function mayOpen(item: SettingsItem, can: (scope: string) => boolean, admin: boolean) {
	if (admin) return true;
	if (item.coming) return false;
	const need = NEEDS[item.slug];
	return need !== undefined && can(need);
}

/** Whether Settings has anything for this person at all. */
export const hasSettings = (can: (scope: string) => boolean, admin: boolean) =>
	SETTINGS.some((i) => mayOpen(i, can, admin));

/**
 * Whether every typed word starts a word in `text` — "port" finds a port,
 * not "export" or "reports".
 */
export function found(text: string, query: string): boolean {
	const q = query.trim().toLowerCase();
	if (q === '') return true;
	const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u);
	return q.split(/\s+/).every((w) => words.some((x) => x.startsWith(w)));
}

/** Whether `item` matches what's typed, over its label, words and status. */
export const matches = (item: SettingsItem, query: string, status = '') =>
	found(`${item.label} ${item.words} ${status}`, query);

/** "75 days ago", "today", from an ISO time — by calendar day where the
 *  person is, so last night at 23:00 is "yesterday" at 08:00. */
export function daysAgo(iso: string, now = Date.now()): string {
	const day = (t: number) => {
		const d = new Date(t);
		return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
	};
	const days = day(now) - day(Date.parse(iso));
	return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

/** Bytes as a person reads them. */
export function size(bytes: number): string {
	const units = ['bytes', 'KB', 'MB', 'GB', 'TB'];
	let n = bytes;
	let u = 0;
	while (n >= 1000 && u < units.length - 1) {
		n /= 1000;
		u++;
	}
	return `${u === 0 ? n : n.toFixed(n < 10 ? 1 : 0)} ${units[u]}`;
}

/** Up time, roughly: "10 min", "3 h", "4 days". */
export function uptime(secs: number): string {
	if (secs < 3600) return `${Math.max(1, Math.round(secs / 60))} min`;
	if (secs < 172_800) return `${Math.round(secs / 3600)} h`;
	return `${Math.round(secs / 86_400)} days`;
}

/** A backup this old, or none at all, is worth saying so on Settings. */
export const BACKUP_DUE_DAYS = 30;
export function backupDue(lastBackupAt: string | null, now = Date.now()): boolean {
	return lastBackupAt === null || now - Date.parse(lastBackupAt) > BACKUP_DUE_DAYS * 86_400_000;
}
