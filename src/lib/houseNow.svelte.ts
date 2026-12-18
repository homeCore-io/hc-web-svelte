/**
 * The house as every look counts it now, kept once for every page: its
 * lights (lights.ts, `houseLights`), so Home's chips, a room's box, the
 * sidebar and a Lit room's header count the same lights the console does,
 * and its players playing (playing.ts).
 *
 * What knows a room's drawing (pictures.ts) loads after Home's own code, so
 * Home stays within its budget; until it has (before the house has loaded,
 * as a rule), `lightIds` is missing and a box counts its lights by kind.
 */
import { devices } from './devices.svelte.js';
import { rooms } from './rooms.svelte.js';
import { household } from './household.svelte.js';
import { commands } from './commands.svelte.js';
import { playingIds } from './playing.js';

type Counting = typeof import('./houseLights.js');

/**
 * `next`, or `prev` when it holds the same ids. A frame about one sensor
 * makes the sets again, and a new set, however alike, would set every page
 * that reads it working again too.
 */
function kept(
	prev: ReadonlySet<string> | undefined,
	next: ReadonlySet<string>
): ReadonlySet<string> {
	if (prev === undefined || prev.size !== next.size) return next;
	for (const id of next) if (!prev.has(id)) return next;
	return prev;
}

class HouseNow {
	#counting = $state<Counting | undefined>(undefined);
	#loading: Promise<void> | undefined;

	#load(): Counting | undefined {
		this.#loading ??= import('./houseLights.js').then((m) => {
			this.#counting = m;
		});
		return this.#counting;
	}

	/** Every room's lights, then those in no room; missing while loading. */
	lights = $derived.by(() => {
		const m = this.#load();
		return m?.houseLightsNow(devices.byId, rooms.list, household.doc.console);
	});
	/** The ids of every player playing now, as every place counts them (playing.ts). */
	#playing: ReadonlySet<string> | undefined;
	playingIds: ReadonlySet<string> = $derived.by(
		() => (this.#playing = kept(this.#playing, playingIds(devices.byId, commands.pending)))
	);
	/** The ids of every light in the house; missing while loading. */
	#lights: ReadonlySet<string> | undefined;
	lightIds: ReadonlySet<string> | undefined = $derived.by(() => {
		if (this.lights === undefined) return undefined;
		const ids = new Set(this.lights.flatMap((g) => g.lights.map((d) => d.device_id)));
		return (this.#lights = kept(this.#lights, ids));
	});
}

export const houseNow = new HouseNow();
