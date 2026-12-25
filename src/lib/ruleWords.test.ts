import { describe, expect, test } from 'vitest';
import { DEVICES, RULES } from './fixtures/rules.js';
import { newCheck, newWhen } from './ruleEdit.js';
import { houseOf } from './ruleList.js';
import { followUnits } from './units.js';
import {
	type House,
	checkPhrase,
	duration,
	moreOf,
	plain,
	readRule,
	readScript,
	refsOf,
	sentence,
	setPhrase,
	stepOf,
	whenPhrase,
	type Rule
} from './ruleWords.js';

const byId = Object.fromEntries(DEVICES.map((d) => [d.device_id, d]));
const ROOMS = [
	{
		id: '0356f2f0-c775-5447-a1e0-ff326651a8bf',
		name: 'Living Room',
		slug: 'living_room',
		aliases: ['Lounge']
	}
];
const h = houseOf(byId, [{ id: 's1', name: 'Movie' }], RULES, [], undefined, [], ROOMS, [
	{ id: 'rot-1', name: 'Bathroom music' }
]);
const rule = (id: string) => RULES.find((r) => r.id === id) as Rule;
const say = (id: string) => plain(sentence(h, rule(id)));

describe('a rule in one sentence', () => {
	test('a device’s own verb, and its steps', () => {
		expect(say('r-door')).toBe(
			'When Pantry Door opens → turn Reading Lamp on and start Den Fan Timer for 5 min'
		);
	});

	test('like checks and like steps are said once', () => {
		expect(say('r-btn-on')).toBe(
			'When Den Keypad button 1 is pressed, only if Reading Lamp and Corner Lamp are off → turn Reading Lamp and Corner Lamp on and set the LED of button 1 on Den Keypad to On'
		);
	});

	test('a device named by its name in rules reads as the device', () => {
		expect(say('r-music-am')).toBe(
			'When Porch Door closes, only if it’s between 6:00 AM and 12:00 PM → set the volume of Den to 15 % and play the favourite “Morning Piano” on Den'
		);
		expect(refsOf(h, rule('r-music-am')).every((r) => !r.missing)).toBe(true);
	});

	test('a moment without a device starts the sentence itself', () => {
		expect(say('r-gone')).toMatch(/^30 min before sunrise →/);
		expect(say('r-start-1')).toBe(
			'When homeCore starts, only if Pantry Door is open → send “Pantry door was open at start” to telegram'
		);
	});

	test('if/otherwise written as a simple script is read', () => {
		expect(say('r-night')).toBe(
			'When any of Porch Door or Pantry Door opens → if Night is on: turn Corner Lamp on, brightness 30 %'
		);
	});

	test('turned-off steps are left out of the sentence, kept in full', () => {
		expect(say('r-dry')).toBe(
			'When Den Air humidity changes, only if Den Air humidity is below 35 % and Night is off → wait 1 min 30 s'
		);
		const full = readRule(h, rule('r-dry'));
		expect(full.steps.map((s) => s.off)).toEqual([false, true]);
		expect(full.more).toEqual(['Skips a run while one is going', 'Rests 10 min after running']);
	});
});

describe('what a rule names', () => {
	test('a removed device is missing, named by its id; a name the house resolves is not', () => {
		expect(refsOf(h, rule('r-gone'))).toEqual([
			{ id: 'DELETED:zz_old_lamp', missing: true },
			{ id: 'reading_lamp', missing: false }
		]);
		expect(plain(sentence(h, rule('r-gone')))).toContain(
			'turn the removed device “zz_old_lamp” and Reading Lamp off'
		);
	});

	test('scripts name devices too', () => {
		expect(refsOf(h, rule('r-night')).map((r) => r.id)).toContain('core.mode_night');
	});

	test('a per-mode entry names the mode by its full id, as homeCore reads it', () => {
		const perMode = (mode: string) => ({
			...rule('r-door'),
			actions: [
				{ enabled: true, action: { DelayPerMode: { modes: [{ mode, duration_secs: 5 }] } } }
			]
		});
		expect(refsOf(h, perMode('core.mode_night'))).toContainEqual({
			id: 'core.mode_night',
			missing: false
		});
		// homeCore looks `night` up as a device and finds none: the rule never matches it.
		expect(refsOf(h, perMode('night'))).toContainEqual({ id: 'night', missing: true });
		// Nor does it read a mode's name in `mode_id`.
		const byName = { ...rule('r-door'), conditions: [{ ModeIs: { mode_id: 'Night', on: true } }] };
		expect(refsOf(h, byName)).toContainEqual({ id: 'Night', missing: true });
	});

	test('a `mode` a step sets on a device is a value, not a device', () => {
		const ids = refsOf(h, {
			...rule('r-door'),
			actions: [
				{
					enabled: true,
					action: { SetDeviceState: { device_id: 'reading_lamp', state: { mode: 'heat' } } }
				}
			]
		}).map((r) => r.id);
		expect(ids).not.toContain('heat');
		expect(ids).not.toContain('core.mode_heat');
	});

	test('an id the house lacks is marked', () => {
		const p = setPhrase(h, ['no_such'], { on: true });
		expect(p.find((b) => b.device)).toEqual({ t: 'no_such', device: 'no_such', missing: true });
	});
});

describe('every kind homeCore has reads as words', () => {
	test.each([
		[{ SunEvent: { event: 'Sunset', offset_minutes: 0 } }, 'at sunset'],
		[{ SunEvent: { event: 'CivilDusk', offset_minutes: 15 } }, '15 min after dusk'],
		[
			{ TimeOfDay: { time: '07:30:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] } },
			'at 7:30 AM on weekdays'
		],
		[{ TimeOfDay: { time: '09:00:00', days: [] } }, 'at 9:00 AM every day'],
		[{ Periodic: { every_n: 5, unit: 'Minutes' } }, 'every 5 minutes'],
		[
			{ ButtonEvent: { device_id: 'zz_keypad', button_number: 2, event: 'Held' } },
			'Den Keypad button 2 is held'
		],
		[{ ButtonEvent: { device_id: 'zz_bell', event: 'Pushed' } }, 'Front Door Bell doorbell rings'],
		[
			{
				NumericThreshold: {
					device_id: 'zz_air',
					attribute: 'humidity_pct',
					op: 'CrossesBelow',
					value: 30
				}
			},
			'Den Air humidity falls below 30 %'
		],
		[
			{ DeviceAvailabilityChanged: { device_id: 'zz_door_1', to: false, for_duration_secs: 600 } },
			'Pantry Door goes offline for 10 min'
		],
		[{ DeviceBatteryLow: {} }, 'any device’s battery runs low'],
		[{ ModeChanged: { mode_id: 'core.mode_night', to: true } }, 'Night turns on'],
		[
			{
				DeviceStateChanged: { device_id: 'core.timer_den_fan', attribute: 'state', to: 'finished' }
			},
			'Den Fan Timer finishes'
		],
		[
			{
				DeviceStateChanged: {
					device_id: 'zz_door_1',
					attribute: 'open',
					to: true,
					for_duration_secs: 300,
					change_kind: 'physical'
				}
			},
			'Pantry Door opens and stays so for 5 min by hand'
		],
		['ManualTrigger', 'someone runs it'],
		[{ Cron: { expression: '0 7 * * *' } }, 'on the schedule 0 7 * * *'],
		[{ WebhookReceived: { path: 'doorbell' } }, 'the webhook doorbell is called'],
		[{ SomethingNew: { a: 1 } }, 'Something new {"a":1}']
	])('%j', (trigger, words) => {
		expect(plain(whenPhrase(h, trigger))).toBe(words);
	});

	test.each([
		[
			{ TimeElapsed: { device_id: 'zz_door_1', attribute: 'open', duration_secs: 3600 } },
			'Pantry Door hasn’t changed for 1 h'
		],
		[
			{ Not: { condition: { ModeIs: { mode_id: 'core.mode_night', on: true } } } },
			'not (Night is on)'
		],
		[{ ScriptExpression: { script: 'hour() > 7' } }, 'hour() > 7'],
		[{ PrivateBooleanIs: { name: 'armed', value: true } }, 'its flag armed is set']
	])('%j', (condition, words) => {
		expect(plain(checkPhrase(h, condition))).toBe(words);
	});

	test.each([
		[
			{ Notify: { channel: 'all', message: 'Hi', title: 'Door' } },
			'send “Door: Hi” to every channel'
		],
		[
			{ Notify: { channel: 'telegram', message: 'Hi', title: null, picture_from: 'zz_lamp_1' } },
			'send “Hi” to telegram, with a picture from Reading Lamp'
		],
		[{ SetMode: { mode_id: 'core.mode_night', command: 'Off' } }, 'turn Night off'],
		[{ RunRuleActions: { rule_id: 'r-door' } }, 'do the steps of “Pantry Door - Opened”'],
		[{ PauseRule: { rule_id: 'gone' } }, 'pause a rule that no longer exists'],
		[
			{ FadeDevice: { device_id: 'zz_lamp_1', target: 0, duration_secs: 120 } },
			'fade Reading Lamp to 0 over 2 min'
		],
		[
			{ CaptureDeviceState: { key: 'before', device_ids: ['zz_lamp_1', 'zz_lamp_2'] } },
			'remember how Reading Lamp and Corner Lamp are set, as before'
		],
		['ExitRule', 'stop here'],
		[{ PublishMqtt: { topic: 'x/y', payload: '1', retain: false } }, 'publish 1 to x/y'],
		[{ RoomOff: { room: 'living_room' } }, 'turn off the lights in Living Room'],
		[{ RoomOn: { room: 'lounge' } }, 'turn the lights in Living Room back on'],
		[
			{ RoomOn: { room: '0356f2f0-c775-5447-a1e0-ff326651a8bf' } },
			'turn the lights in Living Room back on'
		],
		[
			{ RoomOff: { room: 'Den' } },
			'turn off the lights in a room called “Den” that no longer exists'
		],
		[{ PlayFromRotation: { rotation_id: 'rot-1' } }, 'play the next from Bathroom music'],
		[
			{ PlayFromRotation: { rotation_id: 'rot-1', device_id: 'zz_lamp_1' } },
			'play the next from Bathroom music on Reading Lamp'
		],
		[{ AdvanceRotation: { rotation_id: 'gone' } }, 'move a rotation on']
	])('%j', (action, words) => {
		expect(plain(stepOf(h, action).words)).toBe(words);
	});
});

test('scripts it can’t read stay as written', () => {
	expect(
		readScript(h, 'device_state("zz_air")["temperature"] > 21.5 && hour() < 6')
	).toBeUndefined();
	expect(plain(readScript(h, 'device_state("zz_air")["temperature"] > 21.5')!)).toBe(
		'Den Air is above 21.5 °C'
	);
});

test('a threshold kept in °C reads in the person’s units', () => {
	followUnits(() => ({ temperature: 'F', measures: 'us', clock: '12h' }));
	try {
		expect(plain(readScript(h, 'device_state("zz_air")["temperature"] > 21.111')!)).toBe(
			'Den Air is above 70 °F'
		);
	} finally {
		followUnits(() => ({ temperature: 'C', measures: 'metric', clock: '12h' }));
	}
});

test('durations', () => {
	expect([30, 90, 300, 3600, 5400, 172800].map(duration)).toEqual([
		'30 s',
		'1 min 30 s',
		'5 min',
		'1 h',
		'1 h 30 min',
		'2 days'
	]);
});

test('advanced options in words', () => {
	expect(
		moreOf({ ...rule('r-door'), run_mode: { Queued: { max_queue: 3 } }, log_actions: true })
	).toEqual(['Queues up to 3 runs', 'Writes what it does to the log']);
});

describe('several moments and checked ifs (E2, E3)', () => {
	test('every moment is said', () => {
		const r = {
			...rule('r-door'),
			triggers: [{ SunEvent: { event: 'Sunset', offset_minutes: 0 } }, 'SystemStarted']
		};
		expect(say2(r)).toBe(
			'When Pantry Door opens, or at sunset, or when homeCore starts → turn Reading Lamp on and start Den Fan Timer for 5 min'
		);
		expect(readRule(h, r).whens.map(plain)).toEqual([
			'Pantry Door opens',
			'at sunset',
			'homeCore starts'
		]);
	});

	test('an if that asks a check, and running a scene', () => {
		expect(
			plain(
				stepOf(h, {
					Conditional: {
						condition: {
							Or: {
								conditions: [
									{ ModeIs: { mode_id: 'core.mode_night', on: true } },
									{ TimeWindow: { start: '22:00:00', end: '06:00:00' } }
								]
							}
						},
						then_actions: [],
						else_actions: []
					}
				}).words
			)
		).toBe('if any of: Night is on or it’s between 10:00 PM and 6:00 AM');
		expect(
			plain(stepOf(h, { ActivateScenePerMode: { modes: [], default_scene_id: 's1' } }).words)
		).toBe('run Movie');
		expect(
			refsOf(h, {
				...rule('r-door'),
				actions: [
					{
						enabled: true,
						action: {
							Conditional: {
								condition: {
									DeviceState: { device_id: 'gone', attribute: 'on', op: 'Eq', value: true }
								},
								then_actions: [],
								else_actions: []
							}
						}
					}
				]
			})
		).toContainEqual({ id: 'gone', missing: true });
	});
});

const say2 = (r: Rule) => plain(sentence(h, r));

describe('helpers told what to do', () => {
	test('a choice list set, stepped on; words cleared', () => {
		expect(plain(setPhrase(h, ['select_house'], { command: 'select', option: 'Away' }))).toMatch(
			/^set .+ to Away$/
		);
		expect(plain(setPhrase(h, ['select_house'], { command: 'next' }))).toMatch(
			/^move .+ to its next choice$/
		);
		expect(plain(setPhrase(h, ['text_note'], { command: 'clear' }))).toMatch(/^clear /);
	});
});

test('a timer is given more time', () => {
	expect(
		plain(setPhrase(h, ['core.timer_den_fan'], { command: 'extend', duration_secs: 600 }))
	).toBe('add 10 min to Den Fan Timer');
});

describe('alert triggers', () => {
	test('homeCore’s own kind on one plugin’s devices says which plugin', () => {
		const w = (filter: object) => plain(whenPhrase(h, { AlertRaised: { filter } }));
		expect(w({ kind: 'offline', plugin_id: 'plugin.yolink' })).toBe(
			'an offline alert from YoLink is raised'
		);
		expect(w({ kind: 'wet' })).toBe('a water alert is raised');
		expect(w({ plugin_id: 'plugin.wled' })).toBe('a WLED alert is raised');
	});
});

describe('alert triggers by name', () => {
	const named: House = {
		...h,
		plugin: (id) => (id === 'plugin.yolink' ? 'YoLink' : undefined),
		alertRule: (id) => (id === 'r1' ? 'Freezer warming up' : undefined)
	};
	const w = (filter: object) => plain(whenPhrase(named, { AlertRaised: { filter } }));
	test('a plugin by its own spelling', () => {
		expect(w({ kind: 'offline', plugin_id: 'plugin.yolink' })).toBe(
			'an offline alert from YoLink is raised'
		);
	});
	test('one alert rule by its name', () => {
		expect(w({ kind: 'rule', rule_id: 'r1' })).toBe('the alert “Freezer warming up” is raised');
		expect(w({ rule_id: 'r1' })).toBe('the alert “Freezer warming up” is raised');
	});
	test('a rule the house no longer has falls back to its kind', () => {
		expect(w({ kind: 'rule', rule_id: 'gone' })).toBe('a time-rule alert is raised');
	});
});

describe('a rule still being made', () => {
	test('says what is still to choose, never "When changes"', () => {
		const r = {
			id: 'new',
			name: '',
			enabled: true,
			trigger: newWhen('device'),
			conditions: [newCheck('device')]
		} as Rule;
		const said = say2(r);
		expect(said).toMatch(/^When \(choose a device\) /);
		expect(said).toContain('only if (choose a device)');
		expect(sentence(h, r).some((b) => b.todo)).toBe(true);
	});
});

test('a scene being active is said as active, not as its attribute being on', () => {
	const active = (value: boolean, op = 'Eq') =>
		plain(
			checkPhrase(h, {
				DeviceState: { device_id: 'zz_scene_out', attribute: 'active', op, value }
			})
		);
	expect(active(true)).toMatch(/ is active$/);
	expect(active(false)).toMatch(/ is not active$/);
	expect(active(true, 'Ne')).toMatch(/ is not active$/);
	expect(active(true)).not.toMatch(/active is on/);
});

test('times in a sentence follow the person’s clock', () => {
	const at = { TimeOfDay: { time: '23:00:00', days: [] } };
	const say = () => plain(whenPhrase(h, at as never));
	try {
		followUnits(() => ({ temperature: 'C', measures: 'metric', clock: '12h' }));
		expect(say()).toBe('at 11:00 PM every day');
		followUnits(() => ({ temperature: 'C', measures: 'metric', clock: '24h' }));
		expect(say()).toBe('at 23:00 every day');
	} finally {
		followUnits(() => ({ temperature: 'C', measures: 'metric', clock: '12h' }));
	}
});
