/**
 * TRANSITION(core-ids): following devices homeCore renamed, on this
 * screen. It goes when renames stop.
 *
 * homeCore's list of renames (`GET /devices/renamed`) is read once signed
 * in, again whenever `device_renamed` arrives on the event stream, and on
 * every reconnect (homeCore moves its own devices as it starts); a read
 * that fails is tried again a few times meanwhile. Each
 * time, the person's own document and the household's are read through it
 * (`Synced.lens`): every old device id in them becomes the latest. The
 * person's is saved back when that changed anything; the household's only
 * by someone who may edit the house (`content:write`) — for everyone else it
 * is only mapped here, as they see it.
 *
 * A device's settings page, or its details open over a page, that names an
 * old id moves to the new one. The device list drops the old id itself
 * (`devicesAfter`).
 */
import { goto } from '$app/navigation';
import { live } from './live.svelte.js';
import { personal } from './personal.svelte.js';
import { household } from './household.svelte.js';
import { session } from './me.svelte.js';
import {
	readsRenamesAgain,
	RenamesRetry,
	renameIds,
	renameMap,
	renamedHref,
	withRename,
	type RenameMap,
	type Renamed
} from './renames.js';

class Renames {
	/** Old id → latest id. */
	map = $state.raw<RenameMap>(new Map());
	#unfollow: (() => void) | null = null;

	#retry = new RenamesRetry(() => void this.#read());

	/** Read homeCore's list afresh: signed in, a rename, a reconnect. */
	async load(): Promise<void> {
		this.#follow();
		this.#retry.reset();
		await this.#read();
	}

	/**
	 * One read of the list. A failed one is tried again a few times while
	 * the event stream stays up (`RenamesRetry`), then on the next rename
	 * or reconnect.
	 */
	async #read(): Promise<void> {
		let why: string;
		try {
			const res = await fetch('/api/v1/devices/renamed');
			if (res.ok) {
				const list = (await res.json()) as Renamed[];
				if (Array.isArray(list)) {
					this.#retry.reset();
					this.#use(renameMap(list));
					return;
				}
				why = 'homeCore sent something other than a list';
			} else {
				why = `homeCore answered ${res.status}`;
			}
		} catch (e) {
			why = `could not be read (${e instanceof Error ? e.message : String(e)})`;
		}
		const again = this.#retry.failed()
			? 'tried again shortly'
			: 'asked again on the next rename or reconnect';
		console.warn(`renamed devices: ${why}; ${again}`);
	}

	/** Where an id is now: its latest id, or itself. */
	latest(id: string): string {
		return this.map.get(id) ?? id;
	}

	#follow(): void {
		this.#unfollow ??= live.listen((frame) => {
			if (!readsRenamesAgain(frame)) return;
			if (frame.type === 'device_renamed') {
				const { from, to } = frame as unknown as { from?: unknown; to?: unknown };
				if (typeof from !== 'string' || typeof to !== 'string') return;
				// Followed at once; homeCore's list, with any renames this missed, behind it.
				this.#use(withRename(this.map, from, to));
			}
			void this.load();
		});
	}

	#use(map: RenameMap): void {
		this.map = map;
		if (map.size === 0) return;
		const edit = <D>(doc: D) => renameIds(doc, map);
		// A display unlocked by nobody has no document of its own to save.
		personal.lens(edit, () => !session.isDisplay);
		household.lens(edit, () => session.can('content:write'));
		const there = renamedHref(location.href, map);
		if (there !== undefined) void goto(there, { replace: true, reset: false });
	}
}

export const renames = new Renames();
