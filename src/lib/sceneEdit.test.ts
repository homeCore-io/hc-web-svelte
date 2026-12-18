import { describe, expect, it } from 'vitest';
import {
	asSettings,
	copyName,
	asSteps,
	describeState,
	unfinished,
	othersIn,
	sceneable,
	settingsOf,
	shownSettings,
	stateNow,
	runsScene,
	withSetting
} from './sceneEdit.js';
import type { CoreDevice } from './devices.js';

const dimmer: CoreDevice = {
	device_id: 'lutron_overhead',
	name: 'Overhead',
	available: true,
	device_type: 'light',
	attributes: { on: true, brightness_pct: 75, brightness: 191 },
	schema: {
		attributes: {
			on: { kind: 'bool', writable: true, display_name: 'Power' },
			brightness_pct: {
				kind: 'integer',
				writable: true,
				min: 0,
				max: 100,
				step: 1,
				unit: '%',
				display_name: 'Brightness'
			},
			brightness: { kind: 'integer' }
		},
		primary: ['on', 'brightness_pct']
	}
};
const sensor: CoreDevice = {
	device_id: 's',
	name: 'S',
	available: true,
	attributes: { temperature: 20 },
	schema: { attributes: { temperature: { kind: 'float' } } }
};

it('a scene sets what a device says is writable', () => {
	expect(settingsOf(dimmer).map((s) => s.attr)).toEqual(['on', 'brightness_pct']);
	expect(sceneable(dimmer)).toBe(true);
	expect(sceneable(sensor)).toBe(false);
});

it('takes how it is now, and off is just off', () => {
	expect(stateNow(dimmer)).toEqual({ on: true, brightness_pct: 75 });
	expect(stateNow({ ...dimmer, attributes: { on: false, brightness_pct: 40 } })).toEqual({
		on: false
	});
});

it('names the first step that can’t be sent as it is', () => {
	const speaker = {
		device_id: 'sp',
		name: 'Bathroom',
		plugin_id: 'plugin.sonos',
		available: true,
		attributes: {},
		schema: {
			attributes: {},
			actions: [
				{
					id: 'play_favorite',
					label: 'Play a favourite',
					params: [{ name: 'favorite', label: 'Favourite', kind: 'enum', required: true }]
				}
			]
		}
	} as unknown as CoreDevice;
	const name = (d: CoreDevice) => d.name;
	const of = (id: string) => (id === 'sp' ? speaker : undefined);
	expect(unfinished({ sp: { actions: [{ action: 'play_favorite' }] } }, of, name)).toBe(
		'Bathroom, step 1: choose its Favourite'
	);
	expect(unfinished({ sp: { actions: [undefined] } }, of, name)).toBe(
		'Bathroom, step 1: choose what it does'
	);
	expect(
		unfinished({ sp: { actions: [{ action: 'play_favorite', favorite: 'Jazz' }] } }, of, name)
	).toBeNull();
	expect(unfinished({ lamp: { on: true } }, of, name)).toBeNull();
});

it('says a state in words', () => {
	const s = settingsOf(dimmer);
	expect(describeState({ on: true, brightness_pct: 30 }, s)).toBe('on · 30 %');
	expect(describeState({ on: false }, s)).toBe('off');
	// A speaker's mute reads in words, not as a bare false.
	const mute = [{ attr: 'muted', label: 'Muted', kind: 'bool' as const }];
	expect(describeState({ muted: false }, mute)).toBe('not muted');
	expect(describeState({ muted: true }, mute)).toBe('muted');
	expect(describeState({ actions: [{ on: true }] }, s)).toBe('one step');
	expect(describeState({ actions: [{ on: true }, { action: 'x' }] }, s)).toBe('2 steps, in order');
});

const speaker: CoreDevice = {
	device_id: 'sonos_den',
	name: 'Den',
	available: true,
	attributes: { volume: 20, bass: 0, treble: 0, loudness: true, mute: false },
	schema: {
		attributes: Object.fromEntries(
			['volume', 'bass', 'treble'].map((a) => [
				a,
				{
					kind: 'integer',
					writable: true,
					min: a === 'volume' ? 0 : -10,
					max: a === 'volume' ? 100 : 10
				}
			])
		) as never,
		primary: ['volume']
	}
};
speaker.schema!.attributes!.loudness = { kind: 'bool', writable: true };
speaker.schema!.attributes!.mute = { kind: 'bool', writable: true };

it('every setting is there to show, the first few at once and any it sets', () => {
	const all = settingsOf(speaker, Infinity);
	expect(all.map((s) => s.attr)).toEqual(['volume', 'bass', 'treble', 'loudness', 'mute']);
	expect(settingsOf(speaker).length).toBe(3);
	expect(shownSettings(all, { mute: true }, false).map((s) => s.attr)).toEqual([
		'volume',
		'bass',
		'treble',
		'mute'
	]);
	expect(shownSettings(all, {}, true)).toHaveLength(5);
	// A new entry takes only the first few, as it is now.
	expect(stateNow(speaker)).toEqual({ volume: 20, bass: 0, treble: 0 });
});

it('what the form has no control for is kept and named', () => {
	const all = settingsOf(speaker, Infinity);
	expect(othersIn({ volume: 5, favorite: 'Jazz' }, all)).toEqual([['favorite', 'Jazz']]);
	expect(othersIn({ actions: [] }, all)).toEqual([]);
});

it('an entry turns into steps and back', () => {
	expect(asSteps({ brightness_pct: 30, on: true })).toEqual({
		actions: [{ on: true }, { brightness_pct: 30 }]
	});
	expect(asSteps({})).toEqual({ actions: [] });
	expect(asSettings({ actions: [{ on: false }] }, dimmer)).toEqual({ on: false });
	// Steps that aren't one plain state go back to how it is now.
	expect(asSettings({ actions: [{ on: true }, { brightness_pct: 10 }] }, dimmer)).toEqual({
		on: true,
		brightness_pct: 75
	});
	expect(asSettings({ actions: [{ action: 'play_favorite' }] }, dimmer)).toEqual({
		on: true,
		brightness_pct: 75
	});
});

const colourLight = (mode: string): CoreDevice => ({
	device_id: 'hue.lamp',
	name: 'Lamp',
	available: true,
	device_type: 'light',
	attributes: {
		on: true,
		brightness_pct: 60,
		color_temp: 2700,
		color_xy: { x: 0.675, y: 0.322 },
		color_mode: mode
	},
	schema: {
		attributes: {
			on: { kind: 'bool', writable: true },
			brightness_pct: { kind: 'integer', writable: true, min: 0, max: 100, unit: '%' },
			color_temp: { kind: 'color_temp', writable: true, min: 2000, max: 6500, unit: 'K' },
			color_xy: { kind: 'color_xy', writable: true },
			color_mode: { kind: 'string' }
		},
		primary: ['on', 'brightness_pct', 'color_temp']
	}
});

it('offers a light its colour', () => {
	const s = settingsOf(colourLight('xy'), Infinity).find((x) => x.attr === 'color_xy');
	expect(s).toMatchObject({ kind: 'colour', label: 'Colour' });
});

it('takes a light’s colour, or its white, whichever it shows', () => {
	expect(stateNow(colourLight('xy'))).toEqual({
		on: true,
		brightness_pct: 60,
		color_xy: { x: 0.675, y: 0.322 }
	});
	expect(stateNow(colourLight('ct'))).toEqual({ on: true, brightness_pct: 60, color_temp: 2700 });
});

it('takes an off colour light as off, its colour not with it', () => {
	const d = colourLight('xy');
	d.attributes.on = false;
	expect(stateNow(d)).toEqual({ on: false });
});

it('won’t keep an entry that sets nothing', () => {
	const of = () => colourLight('xy');
	expect(unfinished({ 'hue.lamp': {} }, of, (d) => d.name)).toBe(
		'Lamp: choose something for it to set'
	);
});

it('says a colour by its name', () => {
	const d = colourLight('xy');
	expect(describeState(stateNow(d), settingsOf(d, Infinity))).toBe('on · 60 % · red');
	expect(describeState({ color_xy: { x: 0.1, y: 0.5 } }, settingsOf(d, Infinity))).toBe('a colour');
});

it('lets a colour and a colour temperature replace each other', () => {
	const all = settingsOf(colourLight('xy'), Infinity);
	const white = { on: true, color_temp: 2700 };
	const red = withSetting(white, 'color_xy', { x: 0.675, y: 0.322 }, all);
	expect(red).toEqual({ on: true, color_xy: { x: 0.675, y: 0.322 } });
	expect(withSetting(red, 'color_temp', 3000, all)).toEqual({ on: true, color_temp: 3000 });
	expect(withSetting(red, 'on', false, all)).toEqual({ on: false });
});

it('takes a plugin’s scene that can be run, and no other', () => {
	const hueScene: CoreDevice = {
		device_id: 'hue.scene_relax',
		name: 'Relax',
		available: true,
		device_type: 'scene',
		attributes: {},
		schema: { attributes: {}, actions: [{ id: 'activate', label: 'Activate' }] }
	};
	const mute: CoreDevice = { ...hueScene, schema: { attributes: {} } };
	expect(runsScene(hueScene)).toBe(true);
	expect(sceneable(hueScene)).toBe(true);
	expect(sceneable(mute)).toBe(false);
});

describe('a scene’s copy', () => {
	it('is named after it, numbered while that name is taken', () => {
		expect(copyName('Movie night', ['Movie night'])).toBe('Movie night copy');
		expect(copyName('Movie night', ['Movie night', 'movie night COPY'])).toBe('Movie night copy 2');
		expect(copyName(' Dinner ', ['Dinner copy', 'Dinner copy 2'])).toBe('Dinner copy 3');
		expect(copyName('', [])).toBe('Scene copy');
	});
});
