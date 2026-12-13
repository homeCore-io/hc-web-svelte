import { describe, expect, it } from 'vitest';
import { search, type Corpus } from './search.js';
import { HOUSE, ROOMS } from './fixtures/house.js';
import { roomFromCore } from './house.js';

const corpus: Corpus = {
	devices: HOUSE,
	rooms: ROOMS.map(roomFromCore),
	scenes: [{ id: 's1', name: 'Dinner' }],
	pages: [
		{ href: '/', title: 'Home' },
		{ href: '/scenes', title: 'Scenes' }
	]
};
const titles = (q: string) => search(q, corpus).map((h) => h.title);

describe('search (N8)', () => {
	it('finds a room by the start of its name, first', () => {
		expect(titles('kit')[0]).toBe('Kitchen');
	});

	it('every word must match somewhere — name, room or kind', () => {
		expect(titles('den lamp')).toEqual(['Reading lamp']);
		expect(titles('kitchen door')).toEqual(['Back door']);
	});

	it('finds things by what they are', () => {
		expect(titles('leak').sort()).toEqual(['Under sink', 'Water heater']);
	});

	it('scenes, homeCore’s and plugins’, are scenes', () => {
		expect(search('dinner', corpus)[0]).toMatchObject({ type: 'scene', id: 's1' });
		expect(search('movie', corpus)[0]).toMatchObject({ type: 'scene', id: 'caseta_scene_movie' });
	});

	it('pages, by name', () => {
		expect(search('scen', corpus)[0]).toMatchObject({ type: 'page', href: '/scenes' });
	});

	it('says where a device is', () => {
		expect(search('reading', corpus)[0]).toMatchObject({ type: 'device', detail: 'Den · Light' });
	});

	it('nothing typed, nothing found', () => {
		expect(search('  ', corpus)).toEqual([]);
		expect(titles('zzz')).toEqual([]);
	});
});

describe('rules and settings', () => {
	it('finds a rule by name, and a settings page by its words, when given them', () => {
		const corpus = {
			devices: [],
			rooms: [],
			scenes: [],
			pages: [],
			rules: [{ id: 'r1', name: 'Porch at sunset' }],
			settings: [{ slug: 'data', label: 'Data & backups', words: 'backup restore calendars' }]
		};
		expect(search('porch', corpus)[0]).toMatchObject({
			href: '/settings/automations/r1',
			detail: 'Rule'
		});
		expect(search('restore', corpus)[0]).toMatchObject({ href: '/settings/data' });
		expect(search('porch', { ...corpus, rules: undefined })).toEqual([]);
	});
});

describe('a device by its id', () => {
	const lamp = HOUSE.find((d) => d.device_id === 'hue_lamp')!;
	const moved = { ...lamp, device_id: 'hue.0017_lamp' };
	const ids = { ...corpus, devices: [moved, ...HOUSE.filter((d) => d !== lamp)] };

	it('finds a device from its whole id, first', () => {
		expect(search('hue.0017_lamp', ids)[0]).toMatchObject({
			type: 'device',
			id: 'hue.0017_lamp',
			title: 'Reading lamp'
		});
		expect(search('  HUE.0017_LAMP ', ids)[0]).toMatchObject({ id: 'hue.0017_lamp' });
	});

	it('finds devices from the start of an id, once it looks like one', () => {
		expect(search('hue.', ids).map((h) => ('id' in h ? h.id : ''))).toEqual(['hue.0017_lamp']);
		expect(search('yolink_fr', ids)[0]).toMatchObject({ id: 'yolink_front_lock' });
	});

	it('finds the device an old id was renamed to (TRANSITION core-ids)', () => {
		const renamed = new Map([['mode_night', 'core.mode_night']]);
		expect(search('mode_night', { ...ids, renamed })[0]).toMatchObject({ id: 'core.mode_night' });
	});

	it('a word in a name doesn’t match ids', () => {
		// "hue" starts every Hue device's id, but only names decide for a plain word.
		expect(search('hue', ids).map((h) => h.title)).toEqual(['Hue bridge']);
	});
});

describe('a hit found by its id', () => {
	it('says the id beside where it is', () => {
		expect(search('hue_lamp', corpus)[0]).toMatchObject({
			title: 'Reading lamp',
			detail: 'Den · Light · hue_lamp'
		});
		// Found by name, it says only where it is.
		expect(search('reading', corpus)[0]).toMatchObject({ detail: 'Den · Light' });
	});
});
