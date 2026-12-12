/**
 * TRANSITION(core-ids): device ids that homeCore renamed, followed.
 * homeCore moved its own devices to `core.<local id>` (`mode_night` →
 * `core.mode_night`) and keeps the old → latest map (`GET /devices/renamed`). What the
 * UI server keeps — a card's place and settings, favourites, the scenes row,
 * a room's layout — names devices by id, and homeCore can't reach it, so the
 * app rewrites it against that map when it reads it. All of this goes when
 * renames stop.
 *
 * A device id appears in the documents as itself (`roomAudio`, a room's
 * `off` list, a plugin card's settings) or behind a short word and a colon
 * (`device:{id}`, a Lights column's `group:{id}`, `keypad:{id}`), as a value
 * or as a key. Only whole strings are matched, never part of one.
 */

/** One rename, as homeCore lists it: the old id, the latest, and when. */
export interface Renamed {
	from: string;
	to: string;
	renamed_at?: string;
}

/** Old id → latest id. */
export type RenameMap = ReadonlyMap<string, string>;

/**
 * The map from homeCore's list. Each old id leads to the latest id; a chain
 * (a → b, then b → c) is followed to its end; a loop, which homeCore never
 * sends, is dropped.
 */
export function renameMap(list: readonly Renamed[]): RenameMap {
	const step = new Map<string, string>();
	for (const r of list)
		if (typeof r?.from === 'string' && typeof r.to === 'string' && r.from !== r.to)
			step.set(r.from, r.to);
	const out = new Map<string, string>();
	for (const from of step.keys()) {
		let to = step.get(from)!;
		const seen = new Set([from]);
		while (step.has(to) && !seen.has(to)) {
			seen.add(to);
			to = step.get(to)!;
		}
		if (to !== from) out.set(from, to);
	}
	return out;
}

/**
 * Whether a frame from the event stream means homeCore's list of renames is
 * read again: a rename, or a new connection (its `snapshot`). homeCore moves
 * its own devices once, as it starts, with no one connected to hear it: a
 * screen left open across that restart learns of the move only by asking
 * when it reconnects, and one whose first read failed asks again then.
 */
export const readsRenamesAgain = (frame: { type: string }) =>
	frame.type === 'snapshot' || frame.type === 'device_renamed';

/**
 * How long after each failed read of the list to read it again, while the
 * event stream stays up (no reconnect to ask again): a few tries, further
 * apart each time, then none until the next rename or reconnect.
 */
export const RENAMES_RETRY_MS = [5_000, 15_000, 60_000, 300_000] as const;

/**
 * Reads the list again after a failure, at most `delays.length` times in a
 * row. `failed()` schedules the next try (and says whether there is one);
 * `reset()` — a read that worked, or one asked for afresh — cancels any
 * pending try and starts the count again.
 */
export class RenamesRetry {
	#tries = 0;
	#timer: ReturnType<typeof setTimeout> | null = null;
	readonly #run: () => void;
	readonly #delays: readonly number[];

	constructor(run: () => void, delays: readonly number[] = RENAMES_RETRY_MS) {
		this.#run = run;
		this.#delays = delays;
	}

	failed(): boolean {
		this.#cancel();
		const wait = this.#delays[this.#tries];
		if (wait === undefined) return false;
		this.#tries += 1;
		this.#timer = setTimeout(() => {
			this.#timer = null;
			this.#run();
		}, wait);
		return true;
	}

	reset(): void {
		this.#cancel();
		this.#tries = 0;
	}

	#cancel(): void {
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
	}
}

/** The map with one more rename, as `device_renamed` tells it. */
export function withRename(map: RenameMap, from: string, to: string): RenameMap {
	return renameMap([
		...[...map].map(([f, t]) => ({ from: f, to: t })),
		{ from, to },
		// Anything that led to `from` now leads on to `to`.
		...[...map].filter(([, t]) => t === from).map(([f]) => ({ from: f, to }))
	]);
}

/** Where an id is now: its latest id, or itself. */
export const latestId = (map: RenameMap, id: string): string => map.get(id) ?? id;

const PREFIXED = /^([a-z]+):(.+)$/;

/** One string with a renamed device id swapped for the latest, or `undefined` if it names none. */
function swap(s: string, map: RenameMap): string | undefined {
	const whole = map.get(s);
	if (whole !== undefined) return whole;
	const m = PREFIXED.exec(s);
	const to = m ? map.get(m[2]!) : undefined;
	return to === undefined ? undefined : `${m![1]}:${to}`;
}

/**
 * `value` with every renamed device id in it swapped for the latest, as
 * values and as keys, however deep. Gives back the very same object when
 * nothing in it was renamed, so `renameIds(doc, map) === doc` says there is
 * nothing to save; running it twice changes nothing more.
 *
 * Where a list held both the old id and the new, the new one is kept once.
 * Where an object had both as keys, what is under the new one stays.
 */
export function renameIds<T>(value: T, map: RenameMap): T {
	if (map.size === 0) return value;
	return walk(value, map) as T;
}

function walk(value: unknown, map: RenameMap): unknown {
	if (typeof value === 'string') return swap(value, map) ?? value;
	if (Array.isArray(value)) {
		let changed = false;
		const out: unknown[] = [];
		for (const x of value) {
			const y = walk(x, map);
			if (y !== x) {
				changed = true;
				// Renamed into a string the list already has: one is enough.
				if (typeof y === 'string' && (out.includes(y) || value.includes(y))) continue;
			}
			out.push(y);
		}
		return changed ? out : value;
	}
	if (value !== null && typeof value === 'object') {
		const obj = value as Record<string, unknown>;
		let changed = false;
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(obj)) {
			const nk = swap(k, map);
			if (nk === undefined) {
				const w = walk(v, map);
				if (w !== v) changed = true;
				out[k] = w;
				continue;
			}
			changed = true;
			// What is already under the new id stays; the old one's goes.
			if (Object.hasOwn(obj, nk) || Object.hasOwn(out, nk)) continue;
			out[nk] = walk(v, map);
		}
		return changed ? out : value;
	}
	return value;
}

/**
 * Where an address that names a renamed device should go instead: a
 * device's own settings page, or the details open over a page
 * (`?device={id}`). `undefined` when it names none.
 */
export function renamedHref(href: string, map: RenameMap): string | undefined {
	if (map.size === 0) return undefined;
	const url = new URL(href, 'http://app.invalid');
	let moved = false;
	const m = /^\/settings\/devices\/([^/]+)$/.exec(url.pathname);
	if (m) {
		const to = map.get(decodeURIComponent(m[1]!));
		if (to !== undefined) {
			url.pathname = `/settings/devices/${encodeURIComponent(to)}`;
			moved = true;
		}
	}
	const open = url.searchParams.get('device');
	const to = open === null ? undefined : map.get(open);
	if (to !== undefined) {
		url.searchParams.set('device', to);
		moved = true;
	}
	return moved ? url.pathname + url.search + url.hash : undefined;
}
