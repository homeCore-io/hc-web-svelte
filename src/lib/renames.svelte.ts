/**
 * TRANSITION(core-ids): following devices homeCore renamed, on this
 * screen. It goes when renames stop.
 *
 * homeCore's list of renames (`GET /devices/renamed`) is read once signed
 * in, again whenever `device_renamed` arrives on the event stream, and on
 * every reconnect (homeCore moves its own devices as it starts). Each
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

	async load(): Promise<void> {
		this.#follow();
		try {
			const res = await fetch('/api/v1/devices/renamed');
			if (!res.ok) {
				console.warn(
					`renamed devices: homeCore answered ${res.status}; asked again on the next rename or reconnect`
				);
				return;
			}
			const list = (await res.json()) as Renamed[];
			if (Array.isArray(list)) this.#use(renameMap(list));
			else console.warn('renamed devices: homeCore sent something other than a list');
		} catch (e) {
			console.warn(
				'renamed devices: could not be read; asked again on the next rename or reconnect',
				e
			);
		}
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
