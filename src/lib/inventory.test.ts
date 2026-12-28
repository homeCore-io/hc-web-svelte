import { describe, expect, it } from 'vitest';
import {
	counts,
	houseDevices,
	pluginSceneCount,
	kindLabel,
	placeOf,
	pluginKind,
	pluginLabel,
	plugins,
	rowsOf,
	seenText,
	shownRows
} from './inventory.js';
import type { CoreDevice } from './devices.js';
import type { Room } from './house.js';

const NOW = Date.parse('2026-10-16T12:00:00Z');
const dev = (id: string, o: Partial<CoreDevice>): CoreDevice => ({
	device_id: id,
	name: id,
	available: true,
	attributes: {},
	last_seen: '2026-10-16T11:59:30Z',
	...o
});
const rooms: Room[] = [
	{ id: 'garage', name: 'Garage', slug: 'garage', aliases: [], deviceIds: [] }
];
const devices = {
	a: dev('a', {
		name: 'Ch 1',
		plugin_id: 'plugin.ecowitt',
		device_type: 'temperature_sensor',
		attributes: { battery_low: true }
	}),
	b: dev('b', {
		name: 'Door',
		plugin_id: 'plugin.yolink',
		device_type: 'contact_sensor',
		area: 'garage'
	}),
	c: dev('c', { name: 'Movie', plugin_id: 'plugin.hue', device_type: 'scene' }),
	d: dev('d', {
		name: 'Exhaust',
		plugin_id: 'core.glue',
		device_type: 'timer',
		available: false,
		area: 'garage'
	})
};

describe('the device list', () => {
	const rows = rowsOf(devices, rooms, NOW);
	const s = { plugin: '', scenes: false, query: '' };

	it('names plugins and kinds as a person would', () => {
		expect(pluginLabel('plugin.zwave')).toBe('Z-Wave');
		expect(pluginLabel('plugin.nuheat')).toBe('NuHeat');
		expect(pluginLabel('plugin.esphome')).toBe('ESPHome');
		expect(pluginLabel('plugin.espresense')).toBe('ESPresense');
		expect(pluginLabel('sbx.standin')).toBe('Stand-in');
		expect(pluginLabel('core.mode')).toBe('homeCore modes');
		expect(pluginLabel('core.glue')).toBe('homeCore helpers');
		expect(pluginLabel('plugin.new_thing')).toBe('New thing');
		expect(kindLabel('temperature_sensor')).toBe('Temperature sensor');
	});

	it('counts each filter, leaving plugin scenes out unless asked', () => {
		expect(counts(rows, s)).toEqual({ all: 3, noroom: 1, battery: 1, offline: 1 });
		expect(counts(rows, { ...s, scenes: true }).all).toBe(4);
		expect(shownRows(rows, { ...s, filter: 'noroom' }).map((r) => r.id)).toEqual(['a']);
	});

	it('counts devices elsewhere exactly as this list does', () => {
		// Settings and System said 257 devices while this list said 176:
		// they counted the plugins' scenes as devices.
		const house = houseDevices(devices);
		expect(house.length).toBe(counts(rows, s).all);
		expect(house.filter((d) => !d.available).length).toBe(counts(rows, s).offline);
		expect(pluginSceneCount(devices)).toBe(1);
	});

	it('finds by name, room, kind, id or plugin', () => {
		expect(shownRows(rows, { ...s, filter: 'all', query: 'garage' }).map((r) => r.id)).toEqual([
			'b',
			'd'
		]);
		expect(shownRows(rows, { ...s, filter: 'all', query: 'no room' }).map((r) => r.id)).toEqual([
			'a'
		]);
		expect(
			shownRows(rows, { ...s, filter: 'all', query: 'ecowitt temp' }).map((r) => r.id)
		).toEqual(['a']);
	});

	it('keeps to one kind, where a search for its name finds more', () => {
		const some = rows.find((r) => !r.scene)!;
		const only = shownRows(rows, { ...s, filter: 'all', kind: some.kindLabel });
		expect(only.length).toBeGreaterThan(0);
		expect(only.every((r) => r.kindLabel === some.kindLabel)).toBe(true);
		expect(shownRows(rows, { ...s, filter: 'all', kind: '' })).toHaveLength(
			shownRows(rows, { ...s, filter: 'all' }).length
		);
		expect(shownRows(rows, { ...s, filter: 'all', kind: 'No such kind' })).toEqual([]);
	});

	it('says what is wrong', () => {
		const a = rows.find((r) => r.id === 'a')!;
		expect(a.batteryLow && a.warn).toBe(true);
		expect(a.now).toMatch(/battery low/);
		expect(rows.find((r) => r.id === 'd')!.now).toBe('Offline');
		expect(seenText(devices.a, NOW)).toBe('now');
		expect(seenText({ ...devices.a, last_seen: '2026-10-16T11:00:00Z' }, NOW)).toBe('1 h ago');
		expect(seenText({ ...devices.a, last_seen: undefined }, NOW)).toBe('never');
	});

	it('lists plugins with how many devices each has', () => {
		expect(plugins(rows, false).map((p) => `${p.label} ${p.count}`)).toEqual([
			'Ecowitt 1',
			'homeCore helpers 1',
			'YoLink 1'
		]);
	});
});

describe('a copy of a plugin', () => {
	it('is named and known as the plugin it copies', () => {
		expect(pluginLabel('plugin.zwave-2')).toBe('Z-Wave 2');
		expect(pluginLabel('plugin.zwave')).toBe('Z-Wave');
		expect(pluginKind('plugin.lutron-2')).toBe('lutron');
		expect(pluginKind('plugin.lutron')).toBe('lutron');
		expect(pluginKind('plugin.my-thing-2')).toBe('my-thing-2');
	});
});

describe('segments', () => {
	it('keeps the biggest and gathers the rest', async () => {
		const { segments } = await import('./inventory.js');
		const list = [5, 4, 3, 2, 1, 1, 1].map((count, i) => ({ id: `k${i}`, label: `K${i}`, count }));
		const parts = segments(list, 4);
		expect(parts.map((p) => p.id)).toEqual(['k0', 'k1', 'k2', '']);
		expect(parts.at(-1)).toMatchObject({ label: '4 more', count: 5 });
		expect(parts.reduce((n, p) => n + p.share, 0)).toBeCloseTo(1);
	});
	it('is empty for an empty house, and whole when everything fits', async () => {
		const { segments } = await import('./inventory.js');
		expect(segments([])).toEqual([]);
		expect(segments([{ id: 'a', label: 'A', count: 2 }])).toEqual([
			{ id: 'a', label: 'A', count: 2, share: 1 }
		]);
	});
});

describe('homeCore’s modes', () => {
	const mode = {
		device_id: 'core.mode_night',
		name: 'Night',
		plugin_id: 'core',
		device_type: 'mode',
		available: true,
		attributes: { on: false }
	} as unknown as CoreDevice;
	const lamp = {
		device_id: 'hue.lamp',
		name: 'Lamp',
		plugin_id: 'plugin.hue',
		device_type: 'light',
		available: true,
		attributes: { on: true }
	} as unknown as CoreDevice;
	const rows = rowsOf({ [mode.device_id]: mode, [lamp.device_id]: lamp }, []);
	const s = { plugin: '', scenes: false, query: '' };

	it('are in System, not in no room', () => {
		expect(rows.map((r) => [r.id, placeOf(r)])).toEqual([
			['hue.lamp', 'No room'],
			['core.mode_night', 'System']
		]);
		expect(counts(rows, s).noroom).toBe(1);
		expect(shownRows(rows, { ...s, filter: 'noroom' }).map((r) => r.id)).toEqual(['hue.lamp']);
	});

	it('are found by the word system', () => {
		expect(shownRows(rows, { ...s, filter: 'all', query: 'system' }).map((r) => r.id)).toEqual([
			'core.mode_night'
		]);
	});
});
