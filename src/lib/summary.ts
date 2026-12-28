/**
 * The generated home's summaries (D1, C5): what's on, what's open, what's
 * playing — for the house as chips, and for each room as one line — and which
 * devices a room's "All off" turns off.
 *
 * Built from the card descriptions, so a summary never disagrees with the
 * cards it summarises.
 */
import { cardFor, INFRASTRUCTURE, SENSORS, type CardView } from './card.js';
import { roomSlug, type CoreDevice, type Devices } from './devices.js';
import type { Room } from './house.js';
import { cameraLightCards, isCameraLight } from './cameraLights.js';
import { cardOpen, cardSecurity, cardUnlocked, openWords } from './security.js';

export interface Chip {
	key: string;
	text: string;
	icon: 'light' | 'door-open' | 'tv' | 'water' | 'unlock' | 'alert';
	alert: boolean;
	ids: string[];
}

/** Kinds whose "on" a person would call a light, when the house's lights aren't given. */
const LIGHTS = new Set(['light']);

/**
 * The cards that are lights: those in `lights`, the house's lights as every
 * place counts them (lights.ts, `houseNow.lightIds`); without it, lights
 * that aren't a camera's spotlight.
 */
/** The cards playing: those in `playingIds` (playing.ts); without them, those that say so. */
const playingCards = (cards: CardView[], playingIds?: ReadonlySet<string>): CardView[] =>
	cards.filter((c) =>
		playingIds ? playingIds.has(c.id) : c.available && c.stateLine.startsWith('Playing')
	);

function lightCards(cards: CardView[], lights?: ReadonlySet<string>): CardView[] {
	if (lights) return cards.filter((c) => lights.has(c.id));
	const spot = cameraLightCards(cards);
	return cards.filter((c) => LIGHTS.has(c.kind) && !spot.has(c.id));
}
/** Kinds "All off" turns off. Never a lock, a mode or a timer. */
const ALL_OFF = new Set(['light', 'switch', 'outlet', 'fan', 'media_player', 'tv', 'speaker']);

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The chips at the top of Home, in a fixed order; only those with something
 * to say. `cards` are the house's; `lights`, the ids of its lights
 * (`houseNow.lightIds`); `playingIds`, its players playing (playing.ts).
 */
export function houseChips(
	cards: CardView[],
	lights?: ReadonlySet<string>,
	playingIds?: ReadonlySet<string>,
	all?: Devices
): Chip[] {
	const lit = lightCards(cards, lights).filter((c) => c.available && c.tone === 'on');
	// What's open and unlocked as security counts it, by the household's choice in `all`.
	const open = cards.filter((c) => cardOpen(c, all));
	const unlocked = cards.filter((c) => cardUnlocked(c, all));
	const playing = playingCards(cards, playingIds);
	const wet = cards.filter((c) => c.alarm === 'wet');
	const chips: Chip[] = [];
	if (wet.length > 0)
		chips.push({
			key: 'wet',
			text: plural(wet.length, 'leak', 'leaks'),
			icon: 'water',
			alert: true,
			ids: ids(wet)
		});
	if (open.length > 0)
		chips.push({
			key: 'open',
			// A watched device active isn't open: counted with them, they're to check.
			text: open.some((c) => cardSecurity(c, all) === 'watch')
				? `${open.length} to check`
				: `${open.length} open`,
			icon: 'door-open',
			alert: false,
			ids: ids(open)
		});
	if (unlocked.length > 0)
		chips.push({
			key: 'unlocked',
			text: `${unlocked.length} unlocked`,
			icon: 'unlock',
			alert: false,
			ids: ids(unlocked)
		});
	if (lit.length > 0)
		chips.push({
			key: 'lights',
			text: plural(lit.length, 'light on', 'lights on'),
			icon: 'light',
			alert: false,
			ids: ids(lit)
		});
	if (playing.length === 1)
		chips.push({
			key: 'playing',
			text: `${playing[0]!.name} playing`,
			icon: 'tv',
			alert: false,
			ids: ids(playing)
		});
	else if (playing.length > 1)
		chips.push({
			key: 'playing',
			text: `${playing.length} playing`,
			icon: 'tv',
			alert: false,
			ids: ids(playing)
		});
	return chips;
}

/**
 * A room's one line: lights on, the temperature, anything open, anything
 * playing. `temperature` is the room's, as its box says it (`roomBox.ts`),
 * so the line and the box never show two numbers for one room. `lights`
 * are the house's lights (`houseNow.lightIds`); a switch that isn't one is a switch.
 */
export function roomSummary(
	cards: CardView[],
	temperature?: string,
	lights?: ReadonlySet<string>,
	playingIds?: ReadonlySet<string>,
	all?: Devices
): string {
	const parts: string[] = [];
	const wet = cards.filter((c) => c.alarm === 'wet').length;
	if (wet > 0) parts.push(wet === 1 ? 'Leak' : `${wet} leaks`);
	const lamps = lightCards(cards, lights);
	const on = lamps.filter((c) => c.available && c.tone === 'on').length;
	if (on > 0) parts.push(plural(on, 'light on', 'lights on'));
	// Everything else "All off" would turn off, so the button never sits beside
	// a summary that says nothing is on.
	const switches = cards.filter(
		(c) =>
			c.available &&
			(c.kind === 'switch' || c.kind === 'outlet') &&
			c.tone === 'on' &&
			!lamps.includes(c)
	).length;
	if (switches > 0) parts.push(plural(switches, 'switch on', 'switches on'));
	const fans = cards.filter((c) => c.available && c.kind === 'fan' && c.tone === 'on').length;
	if (fans > 0) parts.push(plural(fans, 'fan on', 'fans on'));
	if (temperature) parts.push(temperature);
	const open = openWords(
		cards.filter((c) => cardOpen(c, all)),
		all
	);
	if (open) parts.push(open);
	const playing = playingCards(cards, playingIds);
	if (playing.length === 1) parts.push(`${playing[0]!.name} playing`);
	else if (playing.length > 1) parts.push(`${playing.length} playing`);
	return parts.length > 0 ? parts.join(' · ') : 'All quiet';
}

/**
 * What "All off" would turn off in a room right now — empty hides the button.
 * Never a camera's spotlight, which isn't one of the room's lights: it is told
 * by its camera in `all`, the house's devices, else among `cards`.
 */
export function allOffTargets(cards: CardView[], all?: Devices): CardView[] {
	const spot = all ? undefined : cameraLightCards(cards);
	return cards.filter(
		(c) =>
			c.available &&
			!(all ? isCameraLight({ device_id: c.id }, all) : spot!.has(c.id)) &&
			ALL_OFF.has(c.kind) &&
			c.control !== null &&
			((c.control.kind === 'switch' && c.control.on) ||
				(c.control.kind === 'play' && c.tone !== 'off'))
	);
}

/** Normalise a room name or slug the way homeCore does. */
export function slugOf(value: string): string {
	return value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '');
}

// Every frame asks which room each device is in, from many places: the
// answer is kept per device record (a frame replaces only the one it is
// about) and per room list, so it is worked out once.
const slugs = new WeakMap<CoreDevice, string | null>();
const indexes = new WeakMap<Room[], Map<string, Room>>();

/** The device's room slug, as rooms' slugs are written; `undefined` for none. */
function deviceSlug(d: CoreDevice): string | undefined {
	let s = slugs.get(d);
	if (s === undefined) {
		const slug = roomSlug(d);
		s = slug === undefined ? null : slugOf(slug);
		slugs.set(d, s);
	}
	return s ?? undefined;
}

/** Each slug and alias to its room; the first room that claims one has it, as `find` did. */
function roomIndex(rooms: Room[]): Map<string, Room> {
	let index = indexes.get(rooms);
	if (index === undefined) {
		index = new Map();
		for (const r of rooms) {
			if (!index.has(r.slug)) index.set(r.slug, r);
			for (const a of r.aliases) if (!index.has(a)) index.set(a, r);
		}
		indexes.set(rooms, index);
	}
	return index;
}

/** The room a device belongs to, by its slug or any of the room's aliases. */
export function roomOf(d: CoreDevice, rooms: Room[]): Room | undefined {
	const s = deviceSlug(d);
	return s === undefined ? undefined : roomIndex(rooms).get(s);
}

/**
 * homeCore's modes are the house's own, not things in a room: they are never
 * asked for a room and never counted as missing one.
 */
export const isSystemDevice = (d: CoreDevice): boolean => d.device_type === 'mode';

/** The word for where a system device is, in place of a room's name. */
export const SYSTEM_PLACE = 'System';

/**
 * Where a device is, in words: its room's name, "System" for one that has no
 * room by nature, otherwise "No room" (`none` to word that differently).
 */
export function placeName(d: CoreDevice, rooms: Room[], none = 'No room'): string {
	return roomOf(d, rooms)?.name ?? (isSystemDevice(d) ? SYSTEM_PLACE : none);
}

let grouped: { devices: Devices; rooms: Room[]; out: Map<string, CoreDevice[]> } | undefined;

/**
 * Devices grouped by room id; devices in no room under `''`. The same map
 * for the same devices and rooms, since a dozen places ask after every
 * frame: read it, never change it.
 */
export function byRoom(devices: Devices, rooms: Room[]): Map<string, CoreDevice[]> {
	if (grouped?.devices === devices && grouped.rooms === rooms) return grouped.out;
	const out = new Map<string, CoreDevice[]>();
	for (const d of Object.values(devices)) {
		const key = roomOf(d, rooms)?.id ?? '';
		const list = out.get(key);
		if (list) list.push(d);
		else out.set(key, [d]);
	}
	// Shared by every caller: frozen while developing, so a change made to
	// it in place fails loudly instead of reaching the others.
	if (import.meta.env?.DEV) for (const list of out.values()) Object.freeze(list);
	grouped = { devices, rooms, out };
	return out;
}

export interface Section {
	key: 'controls' | 'scenes' | 'sensors' | 'other';
	title: string;
	cards: CardView[];
}

/** A generated room page: things to use, scenes, readings, then infrastructure. */
export function roomSections(cards: CardView[]): Section[] {
	const by = (a: CardView, b: CardView) => a.name.localeCompare(b.name);
	const scenes = cards.filter((c) => c.kind === 'scene').sort(by);
	const sensors = cards.filter((c) => SENSORS.has(c.kind)).sort(by);
	const other = cards.filter((c) => INFRASTRUCTURE.has(c.kind)).sort(by);
	const placed = new Set([...scenes, ...sensors, ...other]);
	const controls = cards.filter((c) => !placed.has(c)).sort(by);
	const sections: Section[] = [
		{ key: 'controls', title: 'Controls', cards: controls },
		{ key: 'scenes', title: 'Scenes', cards: scenes },
		{ key: 'sensors', title: 'Sensors', cards: sensors },
		{ key: 'other', title: 'Other', cards: other }
	];
	return sections.filter((s) => s.cards.length > 0);
}

export function cardsOf(devices: CoreDevice[], now = Date.now()): CardView[] {
	return devices.map((d) => cardFor(d, now));
}

function ids(cards: CardView[]): string[] {
	return cards.map((c) => c.id);
}
