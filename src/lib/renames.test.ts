import { describe, expect, it, vi } from 'vitest';
import {
	RENAMES_RETRY_MS,
	RenamesRetry,
	readsRenamesAgain,
	renameIds,
	renameMap,
	renamedHref,
	withRename
} from './renames.js';
import type { HouseDoc, PersonDoc } from './layers.js';

const OLD = 'hue_bridge1_light_abc';
const NEW = 'hue.bridge1_abc';
const map = renameMap([{ from: OLD, to: NEW, renamed_at: '2026-12-10T00:00:00Z' }]);

describe('renameMap', () => {
	it('follows a chain to the latest id, and drops a loop', () => {
		const m = renameMap([
			{ from: 'a', to: 'b' },
			{ from: 'b', to: 'c' },
			{ from: 'x', to: 'y' },
			{ from: 'y', to: 'x' }
		]);
		expect(m.get('a')).toBe('c');
		expect(m.get('b')).toBe('c');
		expect(m.has('x')).toBe(false);
		expect(m.has('y')).toBe(false);
	});

	it('takes one more rename from the event stream', () => {
		const m = withRename(renameMap([{ from: 'a', to: 'b' }]), 'b', 'c');
		expect(m.get('a')).toBe('c');
		expect(m.get('b')).toBe('c');
	});
});

describe('when the list is read again', () => {
	it('on a rename, and on every connect: core moves its devices as it starts', () => {
		expect(readsRenamesAgain({ type: 'device_renamed' })).toBe(true);
		expect(readsRenamesAgain({ type: 'snapshot' })).toBe(true);
		expect(readsRenamesAgain({ type: 'device_state_changed' })).toBe(false);
	});
});

describe('renameIds (TRANSITION core-ids)', () => {
	it('rewrites device ids however deep: refs, raw ids, keys and card settings', () => {
		const doc: PersonDoc & { console: unknown } = {
			version: 7,
			schema: 2,
			favourites: [`device:${OLD}`, 'scene:s1'],
			pages: {
				home: [
					{ op: 'hide', ref: `device:${OLD}` },
					{ op: 'move', ref: 'room:r1', before: `device:${OLD}` },
					{ op: 'config', ref: 'card:plugin.lutron/scenes/k1', config: { scenes: [OLD, 'other'] } }
				],
				[`room:r1`]: [{ op: 'rename', ref: `device:${OLD}`, name: 'Lamp' }]
			},
			roomAudio: { r1: OLD },
			home: { scenes: [`device:${OLD}`], weather: { now: `device:${OLD}` } },
			console: {
				rooms: {
					r1: {
						columns: [`group:${OLD}`, `keypad:${OLD}`, 'switches'],
						off: [OLD],
						spots: [{ x: 1, y: 2, device: OLD }],
						links: { spot1: OLD }
					}
				}
			}
		};
		expect(renameIds(doc, map)).toEqual({
			version: 7,
			schema: 2,
			favourites: [`device:${NEW}`, 'scene:s1'],
			pages: {
				home: [
					{ op: 'hide', ref: `device:${NEW}` },
					{ op: 'move', ref: 'room:r1', before: `device:${NEW}` },
					{ op: 'config', ref: 'card:plugin.lutron/scenes/k1', config: { scenes: [NEW, 'other'] } }
				],
				[`room:r1`]: [{ op: 'rename', ref: `device:${NEW}`, name: 'Lamp' }]
			},
			roomAudio: { r1: NEW },
			home: { scenes: [`device:${NEW}`], weather: { now: `device:${NEW}` } },
			console: {
				rooms: {
					r1: {
						columns: [`group:${NEW}`, `keypad:${NEW}`, 'switches'],
						off: [NEW],
						spots: [{ x: 1, y: 2, device: NEW }],
						links: { spot1: NEW }
					}
				}
			}
		});
	});

	it('rewrites keys, keeping what is already under the new id', () => {
		const doc: HouseDoc = {
			version: 1,
			confirm: { devices: { [OLD]: 'always', keep: 'never' } },
			console: { tabs: { [OLD]: 'lights', [NEW]: 'switches' } }
		};
		expect(renameIds(doc, map)).toEqual({
			version: 1,
			confirm: { devices: { [NEW]: 'always', keep: 'never' } },
			console: { tabs: { [NEW]: 'switches' } }
		});
	});

	it('keeps a list from naming the same device twice', () => {
		expect(renameIds([`device:${OLD}`, 'device:x', `device:${NEW}`], map)).toEqual([
			'device:x',
			`device:${NEW}`
		]);
	});

	it('changes only whole strings', () => {
		const doc = { note: `${OLD}x`, other: `x${OLD}`, path: `room:${OLD}/x`, n: 3, b: true };
		expect(renameIds(doc, map)).toBe(doc);
	});

	it('hands back the very same document when nothing matches', () => {
		const doc = { version: 2, favourites: ['device:x'], pages: { home: [] } };
		expect(renameIds(doc, map)).toBe(doc);
		expect(renameIds(doc, new Map())).toBe(doc);
	});

	it('is idempotent: a second pass changes nothing', () => {
		const doc = { favourites: [`device:${OLD}`], audio: { r: OLD } };
		const once = renameIds(doc, map);
		expect(once).not.toBe(doc);
		expect(renameIds(once, map)).toBe(once);
	});

	it('leaves the original as it was', () => {
		const doc = { favourites: [`device:${OLD}`] };
		renameIds(doc, map);
		expect(doc.favourites).toEqual([`device:${OLD}`]);
	});
});

describe('renamedHref', () => {
	it('moves a device’s page and its open details to the new id', () => {
		expect(renamedHref(`http://h/settings/devices/${OLD}?from=plugin:x`, map)).toBe(
			`/settings/devices/${NEW}?from=plugin:x`
		);
		expect(renamedHref(`http://h/rooms/r1?device=${OLD}`, map)).toBe(
			`/rooms/r1?device=${encodeURIComponent(NEW)}`
		);
	});

	it('says nothing for an address that names no renamed device', () => {
		expect(renamedHref(`http://h/settings/devices/${NEW}`, map)).toBeUndefined();
		expect(renamedHref('http://h/?device=other', map)).toBeUndefined();
	});
});

describe('RenamesRetry (TRANSITION core-ids)', () => {
	it('tries a failed read again a few times, further apart, then stops', () => {
		vi.useFakeTimers();
		try {
			let runs = 0;
			const r = new RenamesRetry(() => runs++, [10, 20]);
			expect(r.failed()).toBe(true);
			vi.advanceTimersByTime(9);
			expect(runs).toBe(0);
			vi.advanceTimersByTime(1);
			expect(runs).toBe(1);
			expect(r.failed()).toBe(true);
			vi.advanceTimersByTime(20);
			expect(runs).toBe(2);
			// Out of tries: the next rename or reconnect asks again.
			expect(r.failed()).toBe(false);
			vi.advanceTimersByTime(1_000);
			expect(runs).toBe(2);
		} finally {
			vi.useRealTimers();
		}
	});

	it('a read that worked, or one asked for afresh, cancels the pending try and starts over', () => {
		vi.useFakeTimers();
		try {
			let runs = 0;
			const r = new RenamesRetry(() => runs++, [10]);
			expect(r.failed()).toBe(true);
			r.reset();
			vi.advanceTimersByTime(100);
			expect(runs).toBe(0);
			expect(r.failed()).toBe(true);
			vi.advanceTimersByTime(10);
			expect(runs).toBe(1);
		} finally {
			vi.useRealTimers();
		}
	});

	it('is bounded by default', () => {
		expect(RENAMES_RETRY_MS.length).toBeGreaterThan(0);
		expect(RENAMES_RETRY_MS.length).toBeLessThan(10);
	});
});
