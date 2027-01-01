import { describe, expect, it } from 'vitest';
import {
	candidatesFor,
	codeBits,
	mayStillBeOn,
	offFirstLines,
	stillOnQuestion,
	turnedOffLine,
	changedGroups,
	changedText,
	cleanedLines,
	coreDone,
	deleteLists,
	failedText,
	mergePlugins,
	pluginChangeGroups,
	pluginLines,
	pluginPlaceCount,
	pluginUseGroups,
	mergeCleaned,
	mergeUses,
	handText,
	partsText,
	placeCount,
	useGroups,
	whoName,
	type DeviceUses,
	type PluginPlaces,
	type PluginReferences,
	type Replaced
} from './deviceReplace.js';
import { alertRuleTrouble } from './alerts.js';
import type { CoreDevice } from './devices.js';

const dev = (id: string, name: string, type: string, area?: string, plugin = 'plugin.yolink') =>
	({
		device_id: id,
		name,
		device_type: type,
		area,
		plugin_id: plugin,
		available: true,
		attributes: {}
	}) as unknown as CoreDevice;

const uses: DeviceUses = {
	device_id: 'yolink.door',
	exists: true,
	name: 'Laundry Door',
	automations: [
		{
			id: 'a1',
			name: 'Laundry light',
			enabled: true,
			parts: ['trigger', 'condition'],
			deleted: false,
			by_hand: [{ part: 'action', kind: 'script', field: 'script' }]
		},
		{
			id: 'a2',
			name: 'Door log',
			enabled: false,
			parts: [],
			deleted: false,
			by_hand: [{ part: 'trigger', kind: 'mqtt_topic', field: 'topic_pattern' }]
		}
	],
	scenes: [{ id: 's1', name: 'Goodnight' }],
	alert_rules: [
		{
			id: 'r1',
			name: 'Door left open',
			enabled: true,
			attribute: 'open',
			as: 'device',
			deleted: false
		}
	],
	alert_ignores: [{ id: 'i1', kind: 'low_battery', until: null, note: 'new cell ordered' }],
	helpers: [
		{
			id: 'core.group_doors',
			name: 'All doors',
			role: 'group_member',
			attribute: 'open',
			deleted: false
		},
		{
			id: 'core.threshold_cold',
			name: 'Laundry cold',
			role: 'threshold_source',
			attribute: 'temperature',
			deleted: false
		}
	],
	rotations: [],
	count: 6,
	by_hand_count: 2
};

describe('what uses a device', () => {
	it('says how an automation uses it', () => {
		expect(partsText(uses.automations[0]!)).toBe('Starts it, checks it');
		expect(partsText(uses.automations[1]!)).toBe('Names it in an MQTT topic');
		expect(partsText({ parts: [], deleted: true })).toBe('Names it');
	});

	it('groups every place, with links where the app has a page', () => {
		const groups = useGroups(uses);
		expect(groups.map((g) => g.heading)).toEqual([
			'Automations',
			'Scenes',
			'Alert rules',
			'Ignored alerts',
			'Helpers'
		]);
		expect(groups[0]!.rows[0]).toMatchObject({
			href: '/settings/automations/a1',
			note: 'Starts it, checks it, and names it in text'
		});
		expect(groups[0]!.rows[1]).toMatchObject({ muted: true });
		expect(groups[3]!.rows[0]!.name).toBe('Ignores its low battery alerts: new cell ordered');
		expect(groups[4]!.rows.map((r) => r.note)).toEqual([
			'Group, counts its open',
			'Threshold, follows its temperature'
		]);
		expect(placeCount(uses)).toBe(7);
	});

	it('says what deleting it will do, counting only automations that name it in a field', () => {
		const { lost, lists } = deleteLists(uses);
		expect(lost[0]).toBe('1 automation that names it is turned off until someone changes it.');
		expect(lost).toContain('1 group will lose it as a member.');
		expect(lost).toContain('1 threshold will have nothing to follow until changed.');
		expect(lists).toHaveLength(5);
	});

	it('says what a deletion tidied', () => {
		expect(
			cleanedLines(['Laundry light'], {
				scenes: [{ id: 's1', name: 'Goodnight', left_empty: true }],
				alert_rules: [
					{ id: 'r1', name: 'Door left open', turned_off: true },
					{ id: 'r2', name: 'Any door open' }
				],
				alert_ignores: [{ id: 'i1' }],
				helpers: [
					{ id: 'g', name: 'All doors', role: 'group_member' },
					{ id: 't', name: 'Laundry cold', role: 'threshold_source' }
				],
				failed: [{ step: 'scenes', id: 's2', name: 'Away', error: 'the disk is full' }]
			})
		).toEqual([
			'Turned off 1 automation: Laundry light.',
			'Removed it from 1 scene: Goodnight. Now empty: Goodnight.',
			'Turned off 1 alert rule that watched only it: Door left open.',
			'Removed it from 1 alert rule: Any door open.',
			'Removed 1 ignored alert about it.',
			'Removed it from the group All doors.',
			'Laundry cold has nothing to follow until it is given another device.',
			'Away still names it: the disk is full'
		]);
		expect(cleanedLines([], undefined)).toEqual([]);
	});

	it('asks about several devices at once, each place once, in the same words', () => {
		const other: DeviceUses = {
			...uses,
			device_id: 'yolink.other',
			automations: uses.automations.map((a) => ({ ...a, parts: ['action'] })),
			scenes: [...uses.scenes, { id: 'another', name: 'Away' }]
		};
		const both = mergeUses([uses, other]);
		expect(both.automations).toHaveLength(uses.automations.length);
		expect(both.scenes).toHaveLength(uses.scenes.length + 1);
		expect(both.helpers).toHaveLength(uses.helpers.length);
		const { lost } = deleteLists(both, true);
		expect(lost[0]).toBe(
			`${both.automations.length} automations that name them are turned off until someone changes them.`
		);
		expect(lost).toContain(`${both.scenes.length} scenes will no longer set them.`);
		expect(lost).toContain('1 group will lose them as members.');
		expect(mergeUses([uses])).toMatchObject({ device_id: uses.device_id, count: uses.count });
	});

	it('says what deleting several tidied, each place once', () => {
		const merged = mergeCleaned({
			'yolink.a': {
				scenes: [{ id: 's1', name: 'Goodnight' }],
				alert_rules: [{ id: 'r1', name: 'Any door open' }],
				helpers: [{ id: 'g', name: 'All doors', role: 'group_member' }]
			},
			'yolink.b': {
				scenes: [{ id: 's1', name: 'Goodnight', left_empty: true }],
				alert_rules: [{ id: 'r1', name: 'Any door open', turned_off: true }],
				helpers: [{ id: 'g', name: 'All doors', role: 'group_member', left_empty: true }]
			}
		});
		expect(cleanedLines(['Laundry light'], merged, true)).toEqual([
			'Turned off 1 automation: Laundry light.',
			'Removed them from 1 scene: Goodnight. Now empty: Goodnight.',
			'Turned off 1 alert rule that watched only them: Any door open.',
			'Removed them from the group All doors.'
		]);
		expect(cleanedLines([], mergeCleaned(undefined), true)).toEqual([]);
	});
});

describe('using another device instead', () => {
	it('offers the same kind first, the old device’s room first among them', () => {
		const from = dev('yolink.door', 'Laundry Door', 'contact_sensor', 'laundry_room');
		const all = [
			from,
			dev('hue.lamp', 'Lamp', 'light', 'laundry_room', 'plugin.hue'),
			dev('zigbee.b', 'Back Door', 'contact_sensor', 'kitchen', 'plugin.zigbee'),
			dev('zigbee.a', 'Contact 3', 'contact_sensor', 'laundry_room', 'plugin.zigbee'),
			dev('core.mode_night', 'Night', 'mode', undefined, 'core.modes')
		];
		const groups = candidatesFor(from, all, (d) => d.area ?? undefined);
		expect(groups.map((g) => [g.heading, g.devices.map((d) => d.device_id)])).toEqual([
			['Same kind of device', ['zigbee.a', 'zigbee.b']],
			['Other devices', ['hue.lamp']]
		]);
	});

	it('says what changed in a line', () => {
		const r = {
			changed: {
				automations: [
					{ id: 'a', name: 'A' },
					{ id: 'b', name: 'B' }
				],
				rotations: [],
				scenes: [{ id: 's', name: 'S' }],
				alert_rules: [],
				alert_ignores: [],
				helpers: [],
				name: true,
				room: false
			}
		} as unknown as Replaced;
		expect(changedText(r)).toBe('Changed 2 automations, 1 scene and its name.');
		expect(
			changedGroups({
				changed: {
					...r.changed,
					alert_rules: [{ id: 'r', name: 'Door left open' }],
					alert_ignores: [{ id: 'i' }, { id: 'j' }],
					helpers: [{ id: 'core.group_doors', name: 'All doors' }]
				}
			} as unknown as Replaced).map((g) => [g.heading, g.rows.map((x) => [x.name, x.note])])
		).toEqual([
			[
				'Automations',
				[
					['A', undefined],
					['B', undefined]
				]
			],
			['Scenes', [['S', undefined]]],
			['Alert rules', [['Door left open', undefined]]],
			['Ignored alerts', [['2 ignored alerts now about the new device', undefined]]],
			['Helpers', [['All doors', undefined]]]
		]);
		r.changed = { ...r.changed, automations: [], scenes: [], name: false };
		expect(changedText(r)).toBe('Nothing needed changing.');
	});

	it('words a by-hand item and a device that is gone', () => {
		expect(
			handText({ automation: { id: 'a', name: 'A' }, part: 'action', kind: 'script', field: 's' })
		).toBe('a script in an action');
		expect(whoName({ device_id: 'yolink.door', name: null, exists: false })).toBe(
			'Removed device: yolink.door'
		);
	});
});

it('reads an alert rule’s error as a sentence', () => {
	expect(alertRuleTrouble('references deleted device: yolink.door')).toBe(
		'the device it watched (yolink.door) was deleted.'
	);
	expect(alertRuleTrouble('something else')).toBe('something else.');
});

describe('plugins whose own settings name a device', () => {
	const refs: PluginReferences[] = [
		{
			plugin_id: 'plugin.thermostat',
			asked: true,
			references: [
				{
					id: 'office:sensor',
					device_id: 'yolink.t1',
					where: 'Office thermostat, sensor',
					attribute: 'temperature',
					access: 'read'
				},
				{
					id: 'garage:switch',
					device_id: 'yolink.t1',
					where: 'Garage thermostat, switch',
					attribute: 'on',
					access: 'set'
				}
			]
		},
		{ plugin_id: 'plugin.matter', asked: false, reason: 'it is stopped', references: [] }
	];

	it('lists them by plugin, and names one that could not be asked', () => {
		const groups = pluginUseGroups(refs);
		expect(groups.map((g) => [g.heading, g.rows.map((r) => [r.name, r.note, !!r.muted])])).toEqual([
			[
				'Thermostat',
				[
					['Office thermostat, sensor', 'Reads its temperature', false],
					['Garage thermostat, switch', 'Turns it on and off', false]
				]
			],
			[
				'Matter',
				[['Could not be asked', 'It is stopped. Its settings may still name this device.', true]]
			]
		]);
		expect(groups[0]!.rows[0]!.href).toBe('/settings/plugins/plugin.thermostat');
		expect(pluginUseGroups(undefined)).toEqual([]);
	});

	it('says before a deletion that plugins keep the device, and after it what still names it', () => {
		const u = { ...mergeUses([]), plugins: refs } as DeviceUses;
		const asked = deleteLists(u);
		expect(asked.lost).toEqual([
			"Thermostat names it in its own settings (Office thermostat, sensor; Garage thermostat, switch) and will keep doing so. Deleting does not change a plugin's settings.",
			'Matter could not be asked whether it names it. It is stopped. Its settings may still name it.'
		]);
		expect(asked.lists.map((g) => g.heading)).toEqual(['Thermostat', 'Matter']);
		expect(cleanedLines([], undefined, false, refs)).toEqual([
			'Thermostat still names it: Office thermostat, sensor; Garage thermostat, switch. Give those another device in the plugin, or use another device in its place.',
			'Matter could not be asked whether it names it. It is stopped. Its settings may still name it.'
		]);
		expect(pluginLines(refs, true)[1]).toContain('names them');
	});

	it('merges several devices’ answers, each plugin and place once', () => {
		const merged = mergePlugins([refs, refs, [{ ...refs[1]!, asked: true, reason: null }]]);
		expect(merged).toHaveLength(2);
		expect(merged[0]!.references).toHaveLength(2);
		// Not asked for one of them: the doubt stands.
		expect(merged[1]!.asked).toBe(false);
	});

	const places: PluginPlaces[] = [
		{
			plugin_id: 'plugin.thermostat',
			asked: true,
			places: [
				{
					id: 'office:sensor',
					where: 'Office thermostat, sensor',
					result: 'would_change',
					attribute: 'temperature',
					access: 'read'
				},
				{
					id: 'garage:switch',
					where: 'Garage thermostat, switch',
					result: 'refused',
					reason: 'Door does not report `on` as on or off, so it is not a plug or switch'
				}
			]
		},
		{ plugin_id: 'plugin.matter', asked: false, reason: 'it did not answer within 5 s', places: [] }
	];

	it('previews what each plugin would do, with what stays and why', () => {
		expect(pluginPlaceCount(places, false)).toBe(1);
		expect(
			pluginChangeGroups(places, false).map((g) => [
				g.heading,
				g.rows.map((r) => [r.name, r.note, !!r.muted])
			])
		).toEqual([
			[
				'Thermostat',
				[
					['Office thermostat, sensor', 'Reads its temperature', false],
					[
						'Garage thermostat, switch',
						'Stays as it is: Door does not report `on` as on or off, so it is not a plug or switch',
						true
					]
				]
			],
			[
				'Matter',
				[
					[
						'Could not be asked',
						'It did not answer within 5 s. Its settings may still name the old device.',
						true
					]
				]
			]
		]);
	});

	it('shows what plugins changed, and lets the app’s pages follow when only a plugin held back', () => {
		const done: PluginPlaces[] = [
			{
				...places[0]!,
				places: [{ ...places[0]!.places[0]!, result: 'changed' }, places[0]!.places[1]!]
			},
			places[1]!
		];
		expect(pluginChangeGroups(done, true).map((g) => g.rows.map((r) => r.name))).toEqual([
			['Office thermostat, sensor']
		]);
		// What the plugin adds about a change is said with it.
		const noted: PluginPlaces[] = [
			{
				plugin_id: 'plugin.thermostat',
				asked: true,
				places: [
					{
						id: 'garage:switch',
						where: 'Garage thermostat, switch',
						result: 'changed',
						attribute: 'on',
						access: 'set',
						note: 'The old switch zwave.plug was on and is offline, so it could not be turned off. Check that it is off.'
					}
				]
			}
		];
		expect(pluginChangeGroups(noted, true)[0]!.rows[0]!.note).toBe(
			'Turns it on and off. The old switch zwave.plug was on and is offline, so it could not be turned off. Check that it is off.'
		);
		const r = {
			changed: {
				automations: [{ id: 'a', name: 'A' }],
				rotations: [],
				scenes: [],
				alert_rules: [],
				alert_ignores: [],
				helpers: [],
				name: false,
				room: false
			},
			plugins: done,
			failed: [
				{
					step: 'plugin',
					plugin_id: 'plugin.matter',
					error: 'could not be asked: it did not answer within 15 s'
				},
				{
					step: 'plugin',
					plugin_id: 'plugin.thermostat',
					id: 'garage:switch',
					name: 'Garage thermostat, switch',
					error: 'Door is not a plug or switch'
				}
			]
		} as unknown as Replaced;
		expect(changedText(r)).toBe('Changed 1 automation and 1 plugin setting.');
		expect(coreDone(r)).toBe(true);
		expect(r.failed.map(failedText)).toEqual([
			{
				name: 'Matter',
				why: 'Could not be asked: it did not answer within 15 s. Its settings may still name the old device.'
			},
			{ name: 'Garage thermostat, switch', why: 'Thermostat: Door is not a plug or switch' }
		]);
		expect(coreDone({ failed: [{ step: 'scenes', error: 'disk full' }] })).toBe(false);
	});

	it('says a switch that is on is turned off first, and asks again about one that may still be on', () => {
		const plugins: PluginReferences[] = [
			{
				plugin_id: 'plugin.thermostat',
				asked: true,
				references: [
					{
						id: 'g:switch',
						device_id: 'zigbee.plug',
						where: 'Garage thermostat, switch',
						attribute: 'on',
						access: 'set'
					},
					{
						id: 'g:sensor',
						device_id: 'zigbee.temp',
						where: 'Garage thermostat, sensor',
						attribute: 'temperature',
						access: 'read'
					}
				]
			}
		];
		expect(offFirstLines(plugins, { 'zigbee.plug': true })).toEqual([
			'It is on, and Thermostat switches it (Garage thermostat, switch). homeCore turns it off first, then deletes it.'
		]);
		// Off, or only read: nothing to say.
		expect(offFirstLines(plugins, { 'zigbee.plug': false, 'zigbee.temp': true })).toEqual([]);
		expect(offFirstLines(plugins, { 'zigbee.plug': true }, true)[0]).toContain('One of them is on');

		const said = {
			code: 'may_still_be_on',
			device_id: 'zigbee.plug',
			name: 'Heater Plug',
			reason: 'it is offline, so it cannot be turned off from here',
			off_sent: false,
			controlled_by: [{ plugin_id: 'plugin.thermostat', where: 'Garage thermostat, switch' }]
		};
		expect(mayStillBeOn({ error: 'no' })).toBeNull();
		const q = stillOnQuestion([mayStillBeOn(said)!]);
		expect(q.title).toBe('Heater Plug may still be on');
		expect(q.lost).toEqual([
			'Thermostat (Garage thermostat, switch) switches it. It is offline, so it cannot be turned off from here.',
			'Once it is deleted, nothing in homeCore can turn it off.',
			'Check that it is off before you go on.'
		]);
		expect(turnedOffLine({ sent: true, confirmed: true })).toEqual(['It was turned off first.']);
		expect(
			turnedOffLine({ sent: true, confirmed: false, reason: 'it did not report off' }, 'Kettle')
		).toEqual(['Kettle may still be on: it did not report off. Check it by hand.']);
		expect(codeBits('does not report `temperature` as a number')).toEqual([
			{ text: 'does not report ', code: false },
			{ text: 'temperature', code: true },
			{ text: ' as a number', code: false }
		]);
	});
});
