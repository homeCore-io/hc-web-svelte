import { expect, it } from 'vitest';
import { remapDevice, remapRoom } from './remap.js';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';

it('points everything about the merged room at the one it went into', () => {
	const doc = {
		version: 3,
		icons: { [A]: 'bath', [B]: 'sofa' },
		pages: {
			home: { order: [`room:${A}`, `room:${B}`, 'scene:x'] },
			[`room:${A}`]: { hidden: ['d1'] }
		},
		bar: ['home', `room:${A}`],
		note: `room:${A}x`
	};
	expect(remapRoom(doc, A, B)).toEqual({
		version: 3,
		icons: { [B]: 'sofa' },
		pages: { home: { order: [`room:${B}`, 'scene:x'] }, [`room:${B}`]: { hidden: ['d1'] } },
		bar: ['home', `room:${B}`],
		note: `room:${A}x`
	});
});

const OLD = 'yolink.d88b4c01';
const NEW = 'zigbee.0x00124b0029';

it('points everything about a replaced device at the one used instead', () => {
	const doc = {
		version: 7,
		favourites: [`device:${OLD}`, 'scene:x', `device:${NEW}`],
		pages: { [`room:${A}`]: [{ op: 'hide', ref: `device:${OLD}` }] },
		confirm: { devices: { [OLD]: 'always', [NEW]: 'never' }, kinds: { lock: 'always' } },
		console: { tabs: { [OLD]: 'security' } },
		roomAudio: { [A]: 'sonos.kitchen' },
		roomTemperature: { [A]: OLD },
		weather: { now: `device:${OLD}` },
		note: `${OLD}x`
	};
	expect(remapDevice(doc, OLD, NEW)).toEqual({
		version: 7,
		favourites: [`device:${NEW}`, 'scene:x'],
		pages: { [`room:${A}`]: [{ op: 'hide', ref: `device:${NEW}` }] },
		confirm: { devices: { [NEW]: 'never' }, kinds: { lock: 'always' } },
		console: { tabs: { [NEW]: 'security' } },
		roomAudio: { [A]: 'sonos.kitchen' },
		roomTemperature: { [A]: NEW },
		weather: { now: `device:${NEW}` },
		note: `${OLD}x`
	});
});

it('leaves a document that never named the device as it was', () => {
	const doc = { favourites: ['device:hue.lamp'], icons: { [A]: 'bath' } };
	expect(remapDevice(doc, OLD, NEW)).toEqual(doc);
	expect(remapDevice(remapDevice(doc, OLD, NEW), OLD, NEW)).toEqual(doc);
});
