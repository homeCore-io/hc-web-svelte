import { describe, expect, it } from 'vitest';
import {
	candidatesFor,
	changedGroups,
	changedText,
	cleanedLines,
	deleteLists,
	mergeCleaned,
	mergeUses,
	handText,
	partsText,
	placeCount,
	useGroups,
	whoName,
	type DeviceUses,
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
