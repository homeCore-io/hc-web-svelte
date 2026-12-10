import { describe, expect, test } from 'vitest';
import { choicesFor, removedId, removedIn, removedLabel } from './removedDevices.js';
import { RULES } from './fixtures/rules.js';
import type { CoreDevice } from './devices.js';

describe('a removed device’s placeholder', () => {
	test('is read back to the device’s own id', () => {
		expect(removedId('DELETED:hue_lamp')).toBe('hue_lamp');
		expect(removedId('DELETED:hue.0017_lamp')).toBe('hue.0017_lamp');
		expect(removedId('hue_lamp')).toBeNull();
		expect(removedId('DELETED:')).toBeNull();
		expect(removedId(undefined)).toBeNull();
		expect(removedId(7)).toBeNull();
	});

	test('reads as a removed device, never the raw placeholder', () => {
		expect(removedLabel('hue_lamp')).toBe('Removed device: hue_lamp');
	});

	test('a rule’s removed devices: fields and scripts, each once', () => {
		expect(removedIn(RULES.find((r) => r.id === 'r-gone'))).toEqual(['zz_old_lamp']);
		expect(
			removedIn({
				trigger: { DeviceStateChanged: { device_id: 'DELETED:door_1' } },
				conditions: [{ ScriptExpression: { script: 'device_state("DELETED:door_1").open' } }],
				actions: [
					{ action: { SetDeviceState: { device_id: 'DELETED:lamp_2', state: {} } } },
					{ action: { SetDeviceState: { device_id: 'lamp_3', state: {} } } }
				]
			})
		).toEqual(['door_1', 'lamp_2']);
		expect(removedIn(RULES.find((r) => r.id === 'r-night'))).toEqual([]);
		expect(removedIn(null)).toEqual([]);
	});
});

describe('another device to choose', () => {
	const dev = (id: string, name: string, room?: string) =>
		({ device_id: id, name, plugin_id: 'p', attributes: {}, room }) as unknown as CoreDevice;
	const all = [
		dev('c', 'Ceiling', 'Kitchen'),
		dev('b', 'Bench', undefined),
		dev('a', 'Antenna', 'Den'),
		dev('z', 'Zebra lamp', 'Kitchen')
	];
	test('by room (No room last), then by name, leaving one out', () => {
		const groups = choicesFor(all, (d) => (d as unknown as { room?: string }).room, 'z');
		expect(groups.map((g) => [g.room, g.devices.map((d) => d.device_id)])).toEqual([
			['Den', ['a']],
			['Kitchen', ['c']],
			['No room', ['b']]
		]);
	});
});
