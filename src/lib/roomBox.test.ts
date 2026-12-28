import { describe, expect, it } from 'vitest';
import { followUnits } from './units.js';
import { cardFor } from './card.js';
import { fromList, type CoreDevice } from './devices.js';
import {
	ROOM_BUILT_IN,
	SUMMARY_BUILT_IN,
	prune,
	resolve,
	sourceOf,
	withDefaults,
	roomDescriptor
} from './options.js';
import {
	airReaders,
	bigNumbers,
	fieldPlan,
	fieldText,
	outdoorStation,
	outsideTemperature,
	readingOf,
	roomBox,
	roomChoice,
	roomReadings,
	sourced,
	temperatureChoices,
	troubleOf,
	withRoomTemperature,
	type Box
} from './roomBox.js';
import { homeStyle, styleChanges, styleOf, shellRooms } from './styles.js';

const NOW = Date.parse('2026-10-31T12:00:00Z');
const C = { unit: '°C', kind: 'number', writable: false };
const dev = (
	id: string,
	device_type: string,
	attributes: Record<string, unknown>,
	extra: Partial<CoreDevice> = {}
): CoreDevice => ({
	device_id: id,
	name: id,
	device_type,
	available: true,
	attributes,
	schema: {
		attributes: Object.fromEntries(
			Object.keys(attributes).map((k) => [
				k,
				k === 'temperature'
					? C
					: k === 'humidity'
						? { ...C, unit: '%' }
						: k === 'on'
							? { kind: 'bool', writable: true }
							: { kind: 'number', writable: false }
			])
		)
	} as CoreDevice['schema'],
	...extra
});
const office = [
	dev('desk', 'temperature_sensor', { temperature: 21, humidity: 48 }),
	dev('motion', 'motion_sensor', { motion: true, temperature: 19 }),
	dev('lamp', 'light', { on: true }),
	dev('ceiling', 'light', { on: false })
];
const all = fromList([...office, dev('far', 'temperature_sensor', { temperature: 30 })]);
const box = (o = {}) => {
	const devices = office;
	return roomBox(
		devices,
		devices.map((d) => cardFor(d, NOW)),
		all,
		resolve([o], ROOM_BUILT_IN)
	);
};

describe('settings through the layers (G13)', () => {
	it('first set wins, setting by setting', () => {
		const card = { temperature: ['desk'] };
		const houseDefault = { temperature: 'none', fans: true };
		expect(resolve([undefined, card, undefined, houseDefault], ROOM_BUILT_IN)).toMatchObject({
			temperature: ['desk'],
			fans: true,
			big: 'temperature'
		});
	});

	it('a layer keeps only what differs from what would apply anyway', () => {
		expect(prune({ fans: false, big: 'humidity', lights: undefined }, ROOM_BUILT_IN)).toEqual({
			big: 'humidity'
		});
	});

	it('the sheet’s defaults are what applies without this layer', () => {
		const d = withDefaults(roomDescriptor(), { big: 'lights' });
		expect(d.sections[0]!.fields[0]!.default).toBe('lights');
	});

	it('a source is the natural one unless it says otherwise', () => {
		expect(sourceOf(undefined)).toBe('auto');
		expect(sourceOf([])).toBe('auto');
		expect(sourceOf('none')).toBe('none');
		expect(sourceOf(['a', 'b'])).toEqual(['a', 'b']);
	});
});

describe('readings', () => {
	it('in the person’s units, and only from devices that answer', () => {
		expect(readingOf(office[0]!, 'temperature')).toBe(21);
		expect(readingOf({ ...office[0]!, available: false }, 'temperature')).toBeUndefined();
	});

	it('the room’s thermometers, one sensor, an average of chosen ones, or none', () => {
		// The desk thermometer, not averaged with the motion sensor’s 19.
		expect(sourced('auto', 'temperature', all, office)).toBe(21);
		expect(sourced(['desk'], 'temperature', all, office)).toBe(21);
		expect(sourced(['desk', 'far'], 'temperature', all, office)).toBe(25.5);
		expect(sourced('none', 'temperature', all, office)).toBeUndefined();
		expect(sourced(['gone'], 'temperature', all, office)).toBeUndefined();
	});

	it('a reading kept in °F from an older plugin averages as °F, not °C', () => {
		// Declared °C, written 71.6 with temperature_unit F: 22 °C, not 71.6.
		const stale = dev('hue', 'motion_sensor', { temperature: 71.6, temperature_unit: 'F' });
		const house = fromList([...office, stale]);
		expect(readingOf(stale, 'temperature')).toBeCloseTo(22, 5);
		expect(house.hue!.schema!.attributes.temperature!.unit).toBe('°F');
		expect(sourced(['desk', 'hue'], 'temperature', house, office)).toBeCloseTo(21.5, 5);
	});
});

describe('a room’s temperature: only what reads the air', () => {
	const leak = (id: string) => dev(id, 'water_sensor', { temperature: 18, water_detected: false });
	const freezer = dev('probe', 'temperature_sensor', {
		temperature: -14.3,
		temp_limit_low: -20,
		temp_limit_high: -5
	});
	const fridge = dev(
		'fridge',
		'temperature_sensor',
		{ temperature: 4 },
		{ name: 'Kitchen Fridge' }
	);
	const floor = (t: number) =>
		dev('floor', 'thermostat', { temperature: t, setpoint: 20 }, { plugin_id: 'plugin.nuheat' });
	const sensors = [
		dev('a', 'temperature_sensor', { temperature: 6.7 }),
		dev('b', 'temperature_sensor', { temperature: 10.6 })
	];
	const stat = dev('stat', 'thermostat', { temperature: 6.7, setpoint: 10 });
	const t = (near: CoreDevice[]) => sourced('auto', 'temperature', {}, near);

	it('reads the room’s thermostat first: what it measures, never what it’s set to', () => {
		const garage = [...sensors, freezer, fridge, leak('l'), stat];
		expect(airReaders(garage).map((d) => d.device_id)).toEqual(['stat']);
		expect(t(garage)).toBe(6.7);
		// Whichever plugin it came from: a room with only a floor thermostat reads it.
		expect(t([floor(22.9)])).toBe(22.9);
		// Two thermostats are averaged, as two sensors are.
		expect(t([floor(22), stat, ...sensors])).toBeCloseTo(14.35, 5);
	});

	it('without a thermostat, its thermometers: never a leak sensor, a freezer probe or a fridge', () => {
		const garage = [...sensors, freezer, fridge, leak('l')];
		expect(airReaders(garage).map((d) => d.device_id)).toEqual(['a', 'b']);
		expect(t(garage)).toBeCloseTo(8.65, 5);
	});

	it('passes over a thermostat that’s offline or has no reading, for the sensors', () => {
		const off = { ...stat, available: false };
		expect(t([off, ...sensors])).toBeCloseTo(8.65, 5);
		const blank = dev('blank', 'thermostat', { temperature: null, setpoint: 20 });
		expect(t([blank, ...sensors])).toBeCloseTo(8.65, 5);
		// And an offline sensor, for whatever else reads the air.
		const out = sensors.map((d) => ({ ...d, available: false }));
		expect(t([off, ...out, dev('m', 'motion_sensor', { temperature: 22 })])).toBe(22);
		expect(t([off, ...out])).toBeUndefined();
	});

	it('shows nothing rather than a leak sensor’s own temperature', () => {
		expect(t([leak('sink'), leak('dishwasher')])).toBeUndefined();
		expect(t([freezer])).toBeUndefined();
	});

	it('with only a motion sensor that reads the air, its reading', () => {
		expect(t([leak('l'), dev('m', 'motion_sensor', { temperature: 22 })])).toBe(22);
	});

	it('the box and the house’s figure read the same rule', () => {
		const kitchen = [leak('k1'), leak('k2')];
		const b = roomBox(
			kitchen,
			kitchen.map((d) => cardFor(d, NOW)),
			fromList(kitchen),
			resolve([], ROOM_BUILT_IN)
		);
		expect(b.temperature).toBeUndefined();
	});
});

describe('where a room’s temperature comes from', () => {
	const stat = dev('stat', 'thermostat', { temperature: 20, setpoint: 23, humidity: 33 });
	const sensor = dev('sensor', 'temperature_sensor', { temperature: 18, humidity: 44 });
	const leak = dev('leak', 'water_sensor', { temperature: 25, water_detected: false });
	const room = [sensor, leak, stat];
	const all = fromList([...room, dev('far', 'temperature_sensor', { temperature: 30 })]);
	const read = (chosen?: string, near = room, o = {}) => roomReadings(near, all, o, chosen);

	it('automatic: the thermostat, and its humidity with it', () => {
		expect(read()).toEqual({ temperature: 20, humidity: 33 });
		expect(read('auto')).toEqual({ temperature: 20, humidity: 33 });
	});

	it('automatic without a thermostat: the sensors', () => {
		expect(read(undefined, [sensor, leak])).toEqual({ temperature: 18, humidity: 44 });
	});

	it('automatic with the thermostat offline: the sensors', () => {
		const off = { ...stat, available: false };
		expect(read(undefined, [sensor, leak, off])).toEqual({ temperature: 18, humidity: 44 });
	});

	it('a device chosen: its reading, and its humidity if it has one', () => {
		expect(read('sensor')).toEqual({ temperature: 18, humidity: 44 });
		// Any device in the room that reports one, a leak sensor too; the humidity is then the room’s.
		expect(read('leak')).toEqual({ temperature: 25, humidity: 38.5 });
	});

	it('a device chosen that’s offline shows nothing rather than another’s', () => {
		const off = { ...sensor, available: false };
		expect(read('sensor', [off, leak, stat]).temperature).toBeUndefined();
	});

	it('a choice that’s gone, or moved to another room, is automatic again', () => {
		expect(roomChoice('gone', room)).toBe('auto');
		expect(read('gone')).toEqual({ temperature: 20, humidity: 33 });
		// `far` is still in the house, in another room.
		expect(roomChoice('far', room)).toBe('auto');
		expect(read('far').temperature).toBe(20);
	});

	it('“Don’t show”: no temperature; the humidity is still the room’s', () => {
		expect(roomChoice('none', room)).toBe('none');
		expect(read('none')).toEqual({ temperature: undefined, humidity: 38.5 });
	});

	it('a box’s own sensors win; ones the house no longer has fall back to the room’s', () => {
		expect(read('sensor', room, { temperature: ['far'] }).temperature).toBe(30);
		expect(read('sensor', room, { temperature: 'none' }).temperature).toBeUndefined();
		expect(read('sensor', room, { temperature: ['gone'] }).temperature).toBe(18);
	});

	it('leaves a freezer’s humidity out of the room’s', () => {
		const freezer = dev('probe', 'temperature_sensor', {
			temperature: -14,
			humidity: 80,
			temp_limit_high: -5
		});
		const bare = dev('bare', 'thermostat', { temperature: 8, setpoint: 10 });
		expect(read(undefined, [bare, sensor, freezer])).toEqual({ temperature: 8, humidity: 44 });
	});

	it('offers each device in the room that reports a temperature, thermostats first', () => {
		const lamp = dev('lamp', 'light', { on: true });
		expect(temperatureChoices([lamp, ...room]).map((d) => d.device_id)).toEqual([
			'stat',
			'sensor',
			'leak'
		]);
	});

	it('keeps the choice by room, and clears it for automatic', () => {
		const a = withRoomTemperature<{ version: number; roomTemperature?: Record<string, string> }>(
			{ version: 1 },
			'living',
			'stat'
		);
		expect(a).toEqual({ version: 1, roomTemperature: { living: 'stat' } });
		const b = withRoomTemperature(a, 'den', 'none');
		expect(b.roomTemperature).toEqual({ living: 'stat', den: 'none' });
		expect(withRoomTemperature(withRoomTemperature(b, 'den', 'auto'), 'living', undefined)).toEqual(
			{ version: 1 }
		);
	});

	it('the box shows what the room chose', () => {
		const cards = room.map((d) => cardFor(d, NOW));
		const o = resolve([], ROOM_BUILT_IN);
		expect(roomBox(room, cards, all, o).big).toBe('20°');
		expect(roomBox(room, cards, all, o, undefined, 'sensor').big).toBe('18°');
		expect(roomBox(room, cards, all, o, undefined, 'none').big).toBeUndefined();
		expect(roomBox(room, cards, all, o, undefined, 'gone').big).toBe('20°');
	});
});

describe('a room’s box', () => {
	it('shows the temperature big, then lights and humidity', () => {
		const b = box();
		expect(b.big).toBe('21°');
		expect(b.lines.map((l) => l.text)).toEqual(['1 of 2 lights on', '48%']);
		expect(b.glow).toBe(0.5);
		expect(b.badges.map((x) => x.label)).toEqual(['Someone here']);
	});

	it('takes its temperature from a sensor chosen, or none', () => {
		expect(box({ temperature: ['motion'] }).big).toBe('19°');
		expect(box({ temperature: 'none' }).big).toBeUndefined();
	});

	it('lights as the big number, and details switched off', () => {
		const b = box({ big: 'lights', people: false, lights: false });
		expect(b.big).toBe('1/2');
		expect(b.glow).toBe(0);
		expect(b.badges).toEqual([]);
	});

	it('always says what’s wrong, whatever is switched off (G6)', () => {
		const wet = [
			...office,
			dev('leak', 'water_sensor', { water_detected: true }),
			dev('door', 'contact_sensor', { open: true })
		];
		const b = roomBox(
			wet,
			wet.map((d) => cardFor(d, NOW)),
			all,
			resolve([{ lights: false, doors: false }], ROOM_BUILT_IN)
		);
		expect(b.alarm).toBe(true);
		expect(b.lines.filter((l) => l.alert).map((l) => l.text)).toEqual(['Leak', 'door open']);
	});

	it('says carbon monoxide, as it says smoke', () => {
		const list = [...office, dev('alarm', 'smoke_alarm', { smoke: false, co_detected: true })];
		const b = roomBox(
			list,
			list.map((d) => cardFor(d, NOW)),
			all,
			resolve([{ lights: false, doors: false }], ROOM_BUILT_IN)
		);
		expect(b.alarm).toBe(true);
		expect(b.lines.filter((l) => l.alert).map((l) => l.text)).toEqual(['Carbon monoxide']);
	});

	it('counts open and unlocked as security does, by the household’s choice', () => {
		const list = [
			dev('pantry', 'contact_sensor', { open: true }, { security: false }),
			dev('lock', 'lock', { locked: false }, { security: false }),
			dev('drive', 'motion_sensor', { motion: true }, { name: 'Driveway Motion', security: true })
		];
		const byId = fromList(list);
		const cards = list.map((d) => cardFor(d, NOW));
		const b = roomBox(list, cards, byId, resolve([{ doors: true }], ROOM_BUILT_IN));
		expect(b.lines.filter((l) => l.what === 'open' || l.what === 'unlocked')).toEqual([
			{ text: 'Driveway Motion: Motion', alert: true, what: 'open' }
		]);
		expect(b.marks.map((m) => m.label)).toContain('Driveway Motion: Motion');
		expect(b.marks.map((m) => m.label)).not.toContain('Unlocked');
		expect(troubleOf(b, cards, byId)).toBe('Driveway Motion: Motion');
		// Left out alone, nothing is wrong.
		const out = list.slice(0, 2);
		const quiet = roomBox(out, cards.slice(0, 2), fromList(out), resolve([{}], ROOM_BUILT_IN));
		expect(troubleOf(quiet, cards.slice(0, 2), fromList(out))).toBeUndefined();
	});

	it('names what is wrong as Home rings it, a lock left unlocked too', () => {
		const list = [...office, dev('lock', 'lock', { locked: false })];
		const cards = list.map((d) => cardFor(d, NOW));
		const b = roomBox(list, cards, all, resolve([{ doors: false }], ROOM_BUILT_IN));
		expect(troubleOf(b, cards)).toBe('lock unlocked');
		expect(
			troubleOf(
				box(),
				office.map((d) => cardFor(d, NOW))
			)
		).toBeUndefined();
	});

	it('offers All off only while something is on, and only if asked', () => {
		expect(box().allOff.map((c) => c.id)).toEqual(['lamp']);
		expect(box({ allOff: false }).allOff).toEqual([]);
	});
});

describe('the room field (mockup A)', () => {
	it('a big box: the number, lights then humidity, a note; a small one: one short line', () => {
		const t = fieldText(box());
		expect(t.line).toBe('1 of 2 lights on · 48%');
		expect(t.short).toBe('21° · 1/2 on');
		expect(t.brief).toBe('1/2 on');
		expect(t.lit).toBe(true);
		expect(t.note).toBeUndefined();
		const dark = fieldText(box({ temperature: 'none', lights: false, humidity: 'none' }));
		expect([dark.line, dark.short, dark.lit]).toEqual(['', 'All quiet', false]);
	});

	it('lights as the big number aren’t said again', () => {
		const t = fieldText(box({ big: 'lights' }));
		expect(t.line).toBe('48%');
		expect(t.short).toBe('1/2 on');
	});

	it('marks what’s wrong first, then who’s about; what’s wrong is a small box’s line (G6)', () => {
		const more = [
			...office,
			dev('door', 'contact_sensor', { open: true }),
			dev('plug', 'switch', { on: true }, { available: false })
		];
		const b = roomBox(
			more,
			more.map((d) => cardFor(d, NOW)),
			all,
			resolve([{ doors: false }], ROOM_BUILT_IN)
		);
		expect(b.marks.map((m) => [m.icon, m.tone])).toEqual([
			['door-open', 'alert'],
			['motion', 'calm']
		]);
		const t = fieldText(b);
		// The door is its mark; what's offline is the note, and a small box's line.
		expect(t.note).toEqual({ text: 'plug offline', alert: true, what: 'offline' });
		expect(t.wrong?.text).toBe('plug offline');
	});

	const quiet = (): Box => ({ ...box({ lights: false, people: false }), lines: [], marks: [] });
	const busy = (on: number, marks = 0): Box => ({
		...quiet(),
		lights: { on, of: 8 },
		marks: Array.from({ length: marks }, () => ({ icon: 'fan', label: 'Fan on', tone: 'calm' }))
	});

	it('the three busiest fill a row three tall, the next two are two tall, the rest two by two', () => {
		const rooms = [
			{ ref: 'room:a', box: quiet() },
			{ ref: 'room:b', box: busy(1) },
			{ ref: 'room:c', box: busy(4, 3) },
			{ ref: 'room:d', box: busy(2) },
			{ ref: 'room:e', box: busy(4) },
			{ ref: 'room:f', box: busy(1, 1) },
			{ ref: 'room:g', box: quiet() }
		];
		const plan = fieldPlan(rooms);
		expect(plan.map((p) => [p.ref, p.cols, p.rows, p.big])).toEqual([
			['room:c', 5, 3, true],
			['room:e', 4, 3, true],
			['room:d', 3, 3, true],
			// The next two keep their order.
			['room:b', 3, 2, true],
			['room:f', 3, 2, true],
			['room:a', 2, 2, false],
			['room:g', 2, 2, false]
		]);
		expect(plan.map((p) => `${p.phoneCols}x${p.phoneRows}`)).toEqual([
			'2x2',
			'2x2',
			'2x2',
			'2x1',
			'2x1',
			'1x1',
			'1x1'
		]);
	});

	it('fills its rows when fewer rooms are busy, and a quiet room is never big', () => {
		const one = fieldPlan([
			{ ref: 'a', box: quiet() },
			{ ref: 'b', box: busy(2) }
		]);
		expect(one.map((p) => [p.ref, p.cols, p.big])).toEqual([
			['b', 6, true],
			['a', 2, false]
		]);
		const two = fieldPlan([
			{ ref: 'a', box: busy(1) },
			{ ref: 'b', box: busy(3) }
		]);
		expect(two.map((p) => [p.ref, p.cols])).toEqual([
			['b', 6],
			['a', 6]
		]);
		const four = fieldPlan(['a', 'b', 'c', 'd'].map((ref, i) => ({ ref, box: busy(4 - i) })));
		expect(four.at(-1)).toMatchObject({ ref: 'd', cols: 4, rows: 2 });
		expect(fieldPlan([{ ref: 'x' }])[0]).toMatchObject({ big: false, cols: 2 });
	});
});

describe('the big numbers', () => {
	const rooms = [{ name: 'Office', devices: office, cards: office.map((d) => cardFor(d, NOW)) }];
	const h = { all, rooms, cards: Object.values(all).map((d) => cardFor(d, NOW)) };

	it('in the order chosen, each with a word under it', () => {
		const n = bigNumbers(h, SUMMARY_BUILT_IN);
		expect(n.map((x) => [x.id, x.value, x.sub])).toEqual([
			['inside', '21', 'average of 1 room'],
			['outside', '—', 'no weather station'],
			['lights', '1', 'in 1 room'],
			['playing', '0', 'nothing playing'],
			['open', '0', 'all shut']
		]);
	});

	it('average the house inside from what reads the air, never a leak sensor or a freezer', () => {
		const odd = [
			dev('sink', 'water_sensor', { temperature: 2, water_detected: false }),
			dev('probe', 'temperature_sensor', { temperature: -14, temp_limit_high: -5 })
		];
		const cellar = { name: 'Cellar', devices: odd, cards: odd.map((d) => cardFor(d, NOW)) };
		const inside = bigNumbers({ ...h, rooms: [...rooms, cellar] }, SUMMARY_BUILT_IN)[0];
		expect([inside?.value, inside?.sub]).toEqual(['21', 'average of 1 room']);
	});

	it('say their temperatures in the person’s unit, as cards do', () => {
		followUnits(() => ({ temperature: 'F', measures: 'us', clock: '12h' }));
		const us = bigNumbers(h, SUMMARY_BUILT_IN).find((x) => x.id === 'inside');
		expect([us?.value, us?.unit]).toEqual(['70', '°F']);
		followUnits(() => ({ temperature: 'C', measures: 'metric', clock: '12h' }));
		expect(bigNumbers(h, SUMMARY_BUILT_IN).find((x) => x.id === 'inside')?.unit).toBe('°C');
	});

	it('take a chosen sensor, and drop what isn’t a number they know', () => {
		const n = bigNumbers(h, {
			...SUMMARY_BUILT_IN,
			numbers: ['outside', 'bogus', 'outside', 'humidity'],
			outside: ['far']
		});
		expect(n.map((x) => [x.id, x.value, x.sub])).toEqual([
			['outside', '30', 'far'],
			['humidity', '48', 'average of 1 room']
		]);
	});
});

describe('styles (G3)', () => {
	it('are read back from what they write', () => {
		for (const s of ['list', 'field', 'tiles', 'side'] as const) {
			const { changes, rooms } = styleChanges(s);
			const layout = (changes[0] as unknown as { config: { layout: string } }).config.layout;
			expect(styleOf(layout, rooms)).toBe(s);
		}
	});

	it('show the big numbers but in the list', () => {
		expect(styleChanges('list').changes[1]).toEqual({ op: 'hide', ref: 'section:summary' });
		expect(styleChanges('tiles').changes[1]).toEqual({ op: 'show', ref: 'section:summary' });
	});

	it('Home’s style read from its changes as shown', () => {
		expect(homeStyle([], 'names')).toBe('list');
		expect(homeStyle(styleChanges('field').changes, 'names')).toBe('field');
		expect(homeStyle(styleChanges('field').changes, 'status')).toBe('side');
	});

	it('the sidebar’s rooms: the person’s, else the household’s', () => {
		expect(shellRooms(undefined, undefined)).toBe('names');
		expect(shellRooms({}, { shell: { rooms: 'status' } })).toBe('status');
		expect(shellRooms({ shell: { rooms: 'names' } }, { shell: { rooms: 'status' } })).toBe('names');
	});
});

describe('the temperature outside', () => {
	const station = {
		device_id: 'ws',
		name: 'Station',
		device_type: 'weather_station',
		available: true,
		attributes: { temperature: 13 }
	} as unknown as CoreDevice;
	it('is the house’s weather station, unless a sensor is chosen', () => {
		expect(outsideTemperature({ ...all, ws: station })).toBe(13);
		expect(outsideTemperature(all)).toBeUndefined();
		expect(outsideTemperature({ ...all, ws: station }, ['far'])).toBe(30);
	});

	it('passes over a station that hasn’t reported in an hour', () => {
		const at = (iso: string) => ({ ...station, last_seen: iso });
		const now = Date.parse('2026-11-13T12:00:00Z');
		const fresh = at('2026-11-13T11:15:00Z');
		const old = at('2026-10-31T16:08:05Z');
		expect(outsideTemperature({ ws: fresh }, 'auto', now)).toBe(13);
		expect(outsideTemperature({ ws: old }, 'auto', now)).toBeUndefined();
		expect(outdoorStation({ ws: old }, now)).toBeUndefined();
		// Without a time, or with a station that doesn't say when, it's the station's.
		expect(outsideTemperature({ ws: old })).toBe(13);
		expect(outsideTemperature({ ws: station }, 'auto', now)).toBe(13);
		// A reading that changed lately counts, though the last report was long ago.
		const changed = { ...old, attributes_changed_at: { temperature: '2026-11-13T11:30:00Z' } };
		expect(outsideTemperature({ ws: changed }, 'auto', now)).toBe(13);
		// Home's big number says why there's none.
		const n = bigNumbers({ all: { ws: old }, rooms: [], cards: [], now }, SUMMARY_BUILT_IN);
		expect(n.find((x) => x.id === 'outside')).toMatchObject({
			value: '—',
			sub: 'no recent reading'
		});
	});
});
