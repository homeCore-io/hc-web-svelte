import { timeOf } from './when.js';
import { describe, expect, test } from 'vitest';
import { DEVICES, RULES } from './fixtures/rules.js';
import {
	commonName,
	counts,
	familiesOf,
	familyKey,
	groupsOf,
	tagTitle,
	houseOf,
	likelyFor,
	nameKey,
	onlyTells,
	replaceRemoved,
	repoint,
	rowsOf,
	running,
	shows,
	turnedNote,
	whyNot,
	whenText
} from './ruleList.js';
import type { Rule } from './ruleWords.js';

const byId = Object.fromEntries(DEVICES.map((d) => [d.device_id, d]));
const h = houseOf(byId);
const rows = rowsOf(
	RULES,
	h,
	{ 'r-door': { ran: '2026-10-16T10:00:00Z', failed: 'timeout' } },
	{ 'r-dry': 'Dry' }
);
const row = (id: string) => rows.find((r) => r.rule.id === id)!;

describe('families (E4)', () => {
	test('names alike but for a number, on/off or time of day', () => {
		expect(familyKey('Keypad lutron_72 Btn1 - Living Room On')).toBe(
			'keypad lutron_# btn# - living room'
		);
		expect(familyKey('LED sync - Btn3 LED off (Floor Lamp off)')).toBe('led sync - btn# led');
		expect(familyKey('OH1 Timer Close (Day)')).toBe(familyKey('OH1 Timer Close - Night'));
		expect(familyKey('Garage Lights Off - Timer Finished')).not.toBe(
			familyKey('Deck Lights Off - Timer Finished')
		);
	});

	test('found, and named by what they share', () => {
		const f = familiesOf(RULES);
		expect(f.get('r-btn-on')?.ids).toEqual(['r-btn-on', 'r-btn-off']);
		expect(f.get('r-btn-on')?.label).toBe('Keypad Btn1 - Den');
		expect(f.get('r-music-am')?.label).toBe('Den - Music on Close');
		expect(f.get('r-start-1')?.label).toBe('When homeCore starts');
		expect(f.has('r-door')).toBe(false);
	});

	test('the shared part ends on a whole word', () => {
		expect(commonName(['Office Humidifier On', 'Office Humidifier Off'])).toBe('Office Humidifier');
		expect(commonName(['OH1 Opened', 'OH1 Opened - Night'])).toBe('OH1 Opened');
	});
});

describe('the list', () => {
	test('trouble: homeCore’s error, a missing device, a failed step', () => {
		expect(row('r-gone').trouble).toEqual([
			"homeCore can’t run it: device reference 'zz_old_lamp' did not match any known device",
			'Names “zz_old_lamp”, which the house has no device for'
		]);
		expect(row('r-door').trouble).toEqual(['A step failed when it last ran: timeout']);
		expect(row('r-btn-on').trouble).toEqual([]);
	});

	test('search finds rules by the devices they name', () => {
		expect(rows.filter((r) => shows(r, 'corner', 'all')).map((r) => r.rule.id)).toEqual([
			'r-btn-on',
			'r-btn-off',
			'r-night'
		]);
		expect(rows.filter((r) => shows(r, 'porch door', 'all')).length).toBe(4);
	});

	test('chips count what the search leaves', () => {
		expect(counts(rows, '')).toEqual({ all: 10, attention: 2, off: 2, families: 6, alerts: 0 });
		expect(counts(rows, 'pantry').attention).toBe(1);
	});

	test('started by alerts: its own chip, and a kept rule whose alert was deleted says so', () => {
		const started = {
			id: 'r-door',
			name: 'Door',
			enabled: true,
			links: [],
			other_triggers: 0,
			waiting: false,
			alert_deleted: false
		};
		const kept = {
			...RULES[0]!,
			id: 'r-kept',
			enabled: false,
			error: 'its alert was deleted — choose another trigger or delete it'
		};
		const list = rowsOf([...RULES, kept], h, {}, {}, { 'r-door': started });
		expect(list.filter((r) => shows(r, '', 'alerts')).map((r) => r.rule.id)).toEqual(['r-door']);
		expect(list.find((r) => r.rule.id === 'r-kept')!.trouble).toEqual([
			'Its alert was deleted. Choose another trigger or delete it'
		]);
	});

	test('by tag, rooms first, a family in one place, untagged last', () => {
		const g = groupsOf(rows, ['Den']);
		expect(g.map((x) => `${x.title} ${x.count}`)).toEqual([
			'Den 5',
			'Pantry 2',
			'Startup 1',
			'Not tagged 3'
		]);
		expect(g[0]!.items.map((i) => ('row' in i ? i.row.rule.id : i.family.label))).toEqual([
			'Den - Music on Close',
			'r-dry',
			'Keypad Btn1 - Den'
		]);
	});

	test('a tag reads as a heading', () => {
		expect(tagTitle('tv_time')).toBe('TV time');
		expect(tagTitle('front-door')).toBe('Front door');
		expect(tagTitle('Den')).toBe('Den');
		expect(tagTitle('living room')).toBe('Living room');
		expect(tagTitle('')).toBe('Not tagged');
		expect(tagTitle('mode:core.mode_warm_indoors')).toBe('Mode: Warm indoors');
		expect(tagTitle('_')).toBe('_');
	});

	test('a mode’s rules and message-only rules are known', () => {
		expect(row('r-dry').byMode).toBe('Dry');
		expect(onlyTells(RULES.find((r) => r.id === 'r-start-1')!)).toBe(true);
		expect(onlyTells(RULES.find((r) => r.id === 'r-door')!)).toBe(false);
	});
});

describe('names homeCore resolves', () => {
	test('by id, name in rules, or a name only one device has', () => {
		expect(h.device('zz_door_1')?.name).toBe('Pantry Door');
		expect(h.device('pantry.pantry_door')?.name).toBe('Pantry Door');
		expect(h.device('Corner Lamp')?.device_id).toBe('zz_lamp_2');
		expect(nameKey('Living Room — Lamp!')).toBe('living_room_lamp');
	});

	test('a name two devices share resolves to neither', () => {
		const twins = houseOf({
			a: { ...byId.zz_lamp_1!, device_id: 'a', name: 'Lamp' },
			b: { ...byId.zz_lamp_2!, device_id: 'b', name: 'Lamp' }
		});
		expect(twins.device('lamp')).toBeUndefined();
	});

	test('the device a missing one probably was', () => {
		expect(likelyFor('den', byId)?.device_id).toBe('zz_speaker_den');
		expect(likelyFor('DELETED:fan_timer', byId)).toBeUndefined();
		expect(likelyFor('den_fan', byId)?.device_id).toBe('core.timer_den_fan');
	});

	test('repointing changes fields and scripts, nothing else', () => {
		const r = RULES.find((x) => x.id === 'r-night')!;
		const next = repoint(r, 'core.mode_night', 'core.mode_evening') as Rule;
		expect(JSON.stringify(next)).toContain('device_state(\\"core.mode_evening\\")');
		expect(next.name).toBe(r.name);
		const moved = repoint(
			RULES.find((x) => x.id === 'r-btn-on')!,
			'zz_lamp_1',
			'zz_lamp_9'
		);
		expect(JSON.stringify(moved).match(/zz_lamp_9/g)?.length).toBe(2);
	});
});

test('when it ran, as the list says it', () => {
	const now = Date.parse('2026-10-16T15:00:00');
	expect(whenText(new Date(now - 30_000).toISOString(), now)).toBe('just now');
	expect(whenText(new Date(now - 12 * 60_000).toISOString(), now)).toBe('12 min ago');
	// In the person's own clock (lib/when.ts), never zero-padded.
	const morning = new Date(Date.parse('2026-10-16T08:49:00'));
	expect(whenText(morning.toISOString(), now)).toBe(`today ${timeOf(morning)}`);
	const night = new Date(Date.parse('2026-10-15T22:10:00'));
	expect(whenText(night.toISOString(), now)).toBe(`yesterday ${timeOf(night)}`);
	expect(whenText(undefined, now)).toBe('');
});

describe('a rule homeCore can’t run', () => {
	const held = { ...RULES.find((x) => x.id === 'r-gone')!, enabled: true };
	test('saved as on with a reason, it isn’t running, and needs a look with the reason', () => {
		expect(running(held)).toBe(false);
		expect(running({ enabled: true })).toBe(true);
		expect(running({ enabled: false })).toBe(false);
		const r = rowsOf([held], h)[0]!;
		expect(r.trouble[0]).toMatch(/^homeCore can’t run it: /);
		expect(shows(r, '', 'attention')).toBe(true);
		// It is still on as saved: not among the ones turned off.
		expect(shows(r, '', 'off')).toBe(false);
	});
	test('a deleted device is said plainly, and that the rule was off before', () => {
		expect(whyNot('references deleted device: hue.lamp')).toBe(
			'it names “hue.lamp”, a device that was deleted'
		);
		expect(whyNot('references deleted device: hue.lamp; it was already off')).toBe(
			'it names “hue.lamp”, a device that was deleted. It was off before that, so it stays off until you turn it on'
		);
		expect(whyNot("device reference 'x' did not match any known device.")).toBe(
			"device reference 'x' did not match any known device"
		);
	});
});

describe('several turned on or off at once', () => {
	const a = { id: 'a', name: 'Hall at night', error: 'references deleted device: hue.lamp' };
	const b = { id: 'b', name: 'Porch at dusk', error: 'mode core.mode_away is gone' };
	test('all changed', () => {
		expect(turnedNote({ updated: 3, failed: [] }, true)).toBe('3 automations turned on.');
		expect(turnedNote({ updated: 1, failed: [] }, false, 'Away')).toBe(
			'Away: one automation turned off.'
		);
		expect(turnedNote({ updated: 0, failed: [] }, true)).toBe('No automation was changed.');
	});
	test('some refused: each by name, with why', () => {
		expect(turnedNote({ updated: 2, failed: [a, b] }, true)).toBe(
			'2 automations turned on. 2 could not be turned on. “Hall at night”: it names “hue.lamp”, a device that was deleted. “Porch at dusk”: mode core.mode_away is gone.'
		);
		expect(turnedNote({ updated: 1, failed: [b] }, true, 'Kitchen')).toBe(
			'Kitchen: one automation turned on. One could not be turned on. “Porch at dusk”: mode core.mode_away is gone.'
		);
	});
	test('all refused', () => {
		expect(turnedNote({ updated: 0, failed: [b] }, true)).toBe(
			'“Porch at dusk” could not be turned on: mode core.mode_away is gone.'
		);
		expect(turnedNote({ updated: 0, failed: [a, b] }, true, 'Away')).toBe(
			'Away: none of the 2 could be turned on. “Hall at night”: it names “hue.lamp”, a device that was deleted. “Porch at dusk”: mode core.mode_away is gone.'
		);
	});
	test('the request itself failing is homeCore’s words', () => {
		expect(turnedNote({ updated: 0, failed: [], error: 'homeCore is not answering.' }, true)).toBe(
			'homeCore is not answering.'
		);
	});
});

describe('another device for a removed one, in a draft', () => {
	const off = {
		...RULES.find((x) => x.id === 'r-gone')!,
		error: 'references deleted device: zz_old_lamp'
	};
	test('the placeholder is pointed at it, and the rule is on again', () => {
		const next = replaceRemoved(off, 'zz_old_lamp', 'zz_lamp_9');
		expect(JSON.stringify(next)).not.toContain('DELETED:');
		expect(JSON.stringify(next)).toContain('"zz_lamp_9"');
		expect(next.enabled).toBe(true);
		expect(next.error).toBeUndefined();
		// The draft it came from is left as it was.
		expect(off.enabled).toBe(false);
	});
	test('it stays off while another removed device is left, or when off for another reason', () => {
		const two = repoint(off, 'reading_lamp', 'DELETED:reading_lamp');
		expect(replaceRemoved(two, 'zz_old_lamp', 'zz_lamp_9').enabled).toBe(false);
		const byHand = { ...off, error: undefined };
		expect(replaceRemoved(byHand, 'zz_old_lamp', 'zz_lamp_9').enabled).toBe(false);
	});
	test('one that was off before the device was deleted stays off, without the error', () => {
		const was = { ...off, error: 'references deleted device: zz_old_lamp; it was already off' };
		const next = replaceRemoved(was, 'zz_old_lamp', 'zz_lamp_9');
		expect(next.enabled).toBe(false);
		expect(next.error).toBeUndefined();
	});
});
