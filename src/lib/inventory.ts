/**
 * Settings → Devices (A1): every device the house has, as an admin's list —
 * filters, a row per device, and what's wrong with it. Pure; the page reads
 * the live device store.
 */
import { cardFor, kindOf, ago, type CardSymbol } from './card.js';
import { displayName, type CoreDevice, type Devices } from './devices.js';
import { isSystemDevice, roomOf, SYSTEM_PLACE } from './summary.js';
import type { Room } from './house.js';

export type Filter = 'all' | 'noroom' | 'battery' | 'offline';

export interface Row {
	id: string;
	name: string;
	kind: string;
	kindLabel: string;
	room: Room | undefined;
	/** One of homeCore's own that has no room by nature (a mode): never "No room". */
	system: boolean;
	plugin: string;
	pluginLabel: string;
	/** How it is now, or what's wrong. */
	now: string;
	warn: boolean;
	offline: boolean;
	batteryLow: boolean;
	/** "now", "3 min ago", or "never". */
	seen: string;
	/** A plugin's scene: a device in homeCore's model, but not a thing in a room. */
	scene: boolean;
	/** The symbol its card draws: its kind's, or the one someone chose. */
	icon: CardSymbol;
}

const PLUGIN_NAMES: Record<string, string> = {
	hue: 'Hue',
	lutron: 'Lutron',
	caseta: 'Caséta',
	yolink: 'YoLink',
	ecowitt: 'Ecowitt',
	zwave: 'Z-Wave',
	sonos: 'Sonos',
	roku: 'Roku',
	wled: 'WLED',
	matter: 'Matter',
	isy: 'ISY',
	thermostat: 'Thermostat',
	nuheat: 'NuHeat',
	mysa: 'Mysa',
	esphome: 'ESPHome',
	espresense: 'ESPresense',
	reolink: 'Reolink',
	mcp: 'Assistant',
	weather: 'Weather',
	standin: 'Stand-in'
};

/** The house's own spelling of a plugin it knows ("WLED", not "Wled"). */
export const knownPluginName = (id: string): string | undefined =>
	PLUGIN_NAMES[id.split('.').pop() ?? id];

/** A copy of a plugin, as core names one: `plugin.zwave-2` → [`zwave`, `2`]. */
export function copyOf(id: string): [string, string] | undefined {
	const m = /^(.+)-(\d+)$/.exec(id.split('.').pop() ?? id);
	return m ? [m[1]!, m[2]!] : undefined;
}

/**
 * Which plugin it is, a copy or not: `plugin.lutron-2` → `lutron`. For what
 * the app knows about a plugin (its scenes, floor heat), which every copy has.
 */
export function pluginKind(id: string): string {
	const bare = id.split('.').pop() ?? id;
	const copy = copyOf(bare);
	return copy && PLUGIN_NAMES[copy[0]] ? copy[0] : bare;
}

/** "plugin.zwave" → "Z-Wave"; homeCore's own (core.*) → "homeCore". */
export function pluginLabel(id: string | undefined): string {
	if (!id) return 'Unknown';
	if (id === 'core.mode') return 'homeCore modes';
	if (id.startsWith('core.')) return 'homeCore helpers';
	// The last part names it: "sbx.standin" is the stand-in plugin.
	const bare = id.split('.').pop() ?? id;
	if (PLUGIN_NAMES[bare]) return PLUGIN_NAMES[bare];
	// A second copy: "Z-Wave 2".
	const copy = copyOf(bare);
	if (copy && PLUGIN_NAMES[copy[0]]) return `${PLUGIN_NAMES[copy[0]]} ${copy[1]}`;
	return bare.replace(/[_-]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

/** "temperature_sensor" → "Temperature sensor". */
export const kindLabel = (k: string) =>
	k === '' ? 'Device' : (k[0]!.toUpperCase() + k.slice(1)).replace(/_/g, ' ');

export function seenText(d: CoreDevice, now: number): string {
	if (!d.last_seen) return 'never';
	const ms = now - Date.parse(d.last_seen);
	if (!Number.isFinite(ms)) return 'never';
	return ms < 60_000 ? 'now' : `${ago(ms)} ago`;
}

export function rowOf(d: CoreDevice, rooms: Room[], now = Date.now()): Row {
	const card = cardFor(d, now);
	const kind = kindOf(d);
	const batteryLow = card.alarm === 'low battery';
	const offline = !d.available;
	const warn = card.alarm !== undefined;
	return {
		id: d.device_id,
		name: displayName(d),
		kind,
		kindLabel: kindLabel(kind),
		room: roomOf(d, rooms),
		system: isSystemDevice(d),
		plugin: d.plugin_id ?? '',
		pluginLabel: pluginLabel(d.plugin_id),
		now: offline
			? 'Offline'
			: [card.stateLine, batteryLow ? 'battery low' : ''].filter(Boolean).join(' · '),
		warn,
		offline,
		batteryLow,
		seen: seenText(d, now),
		scene: kind === 'scene',
		icon: card.icon
	};
}

/** The house's devices as the Devices page counts them: a plugin's scenes
 *  are devices in homeCore's model but not things in a room, so they are
 *  left out — everywhere a count of devices is shown. */
export const houseDevices = (devices: Devices): CoreDevice[] =>
	Object.values(devices).filter((d) => kindOf(d) !== 'scene');

/** How many plugin scenes there are (counted with scenes, not devices). */
export const pluginSceneCount = (devices: Devices): number =>
	Object.values(devices).filter((d) => kindOf(d) === 'scene').length;

export function rowsOf(devices: Devices, rooms: Room[], now = Date.now()): Row[] {
	return Object.values(devices)
		.map((d) => rowOf(d, rooms, now))
		.sort((a, b) => a.name.localeCompare(b.name));
}

export interface Shown {
	filter: Filter;
	plugin: string;
	scenes: boolean;
	query: string;
	/** One kind only, by the name the band shows ("Light"); '' or absent for all. */
	kind?: string;
}

/** Where a row is, in words: its room, "System", or "No room". */
export const placeOf = (r: Row): string => r.room?.name ?? (r.system ? SYSTEM_PLACE : 'No room');

const passes = (r: Row, f: Filter) =>
	f === 'all' ||
	(f === 'noroom' && r.room === undefined && !r.system) ||
	(f === 'battery' && r.batteryLow) ||
	(f === 'offline' && r.offline);

/** Rows that pass everything but the chip — what the chips count over. */
function base(rows: Row[], s: Omit<Shown, 'filter'>): Row[] {
	const q = s.query.trim().toLowerCase();
	return rows.filter(
		(r) =>
			(s.scenes || !r.scene) &&
			(s.plugin === '' || r.plugin === s.plugin) &&
			(!s.kind || r.kindLabel === s.kind) &&
			(q === '' ||
				q
					.split(/\s+/)
					.every((w) =>
						`${r.name} ${placeOf(r)} ${r.kindLabel} ${r.id} ${r.pluginLabel}`
							.toLowerCase()
							.includes(w)
					))
	);
}

export const shownRows = (rows: Row[], s: Shown) =>
	base(rows, s).filter((r) => passes(r, s.filter));

export function counts(rows: Row[], s: Omit<Shown, 'filter'>): Record<Filter, number> {
	const b = base(rows, s);
	return {
		all: b.length,
		noroom: b.filter((r) => passes(r, 'noroom')).length,
		battery: b.filter((r) => passes(r, 'battery')).length,
		offline: b.filter((r) => passes(r, 'offline')).length
	};
}

/** Plugins with devices, most first, for the plugin filter. */
export function plugins(
	rows: Row[],
	scenes: boolean
): { id: string; label: string; count: number }[] {
	const by = new Map<string, number>();
	for (const r of rows) if (scenes || !r.scene) by.set(r.plugin, (by.get(r.plugin) ?? 0) + 1);
	return [...by]
		.map(([id, count]) => ({ id, label: pluginLabel(id), count }))
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Kinds of device, most first, for the summary band. */
export function kinds(
	rows: Row[],
	scenes: boolean
): { id: string; label: string; count: number }[] {
	const by = new Map<string, number>();
	for (const r of rows) if (scenes || !r.scene) by.set(r.kindLabel, (by.get(r.kindLabel) ?? 0) + 1);
	return [...by]
		.map(([label, count]) => ({ id: label, label, count }))
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export interface Segment {
	/** What choosing it filters by; '' for the rest together, which filters nothing. */
	id: string;
	label: string;
	count: number;
	/** Its part of the whole, 0 to 1. */
	share: number;
}

/** The biggest `most` as segments of one bar, the rest together as "Other". */
export function segments(
	list: { id: string; label: string; count: number }[],
	most = 6
): Segment[] {
	const total = list.reduce((n, x) => n + x.count, 0);
	if (!total) return [];
	const top = list.length > most ? list.slice(0, most - 1) : list;
	const rest = list.slice(top.length);
	const out = top.map((x) => ({ ...x, share: x.count / total }));
	if (rest.length) {
		const count = rest.reduce((n, x) => n + x.count, 0);
		out.push({ id: '', label: `${rest.length} more`, count, share: count / total });
	}
	return out;
}
