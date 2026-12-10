import { describe, expect, it } from 'vitest';
import { aboutDevice, splitDeviceId } from './deviceId.js';
import type { CoreDevice } from './devices.js';

const device = (id: string, extra: Partial<CoreDevice> = {}): CoreDevice => ({
	device_id: id,
	name: id,
	available: true,
	attributes: {},
	...extra
});

describe('splitDeviceId', () => {
	it('splits at the first dot, by homeCore’s rules', () => {
		expect(splitDeviceId('hue.001788_abc-1')).toEqual({ instance: 'hue', local: '001788_abc-1' });
		expect(splitDeviceId('lutron-2.scene_3_4')).toEqual({
			instance: 'lutron-2',
			local: 'scene_3_4'
		});
	});

	it('a flat id, or one that breaks the rules, has no instance', () => {
		expect(splitDeviceId('hue_bridge_light_1')).toBeUndefined();
		expect(splitDeviceId('Hue.abc')).toBeUndefined();
		expect(splitDeviceId('hue._abc')).toBeUndefined();
		expect(splitDeviceId('hue.a.b')).toBeUndefined();
		expect(splitDeviceId(`hue.${'a'.repeat(65)}`)).toBeUndefined();
	});
});

describe('aboutDevice', () => {
	it('names the instance, the plugin and the hub it sits behind', () => {
		const bridge = device('hue.0017', { name: 'Bridge', name_override: 'Upstairs bridge' });
		const lamp = device('hue.0017_abc', { plugin_id: 'plugin.hue', parent_device_id: 'hue.0017' });
		expect(aboutDevice(lamp, { [bridge.device_id]: bridge })).toEqual({
			id: 'hue.0017_abc',
			instance: 'hue',
			pluginId: 'plugin.hue',
			hub: { id: 'hue.0017', name: 'Upstairs bridge' }
		});
	});

	it('a flat id takes its instance from its plugin; an unknown hub shows its id', () => {
		const d = device('lutron_12', { plugin_id: 'plugin.lutron', parent_device_id: 'gone' });
		expect(aboutDevice(d, {})).toEqual({
			id: 'lutron_12',
			instance: 'lutron',
			pluginId: 'plugin.lutron',
			hub: { id: 'gone', name: undefined }
		});
	});

	it('homeCore’s own devices have no plugin to link to', () => {
		expect(aboutDevice(device('mode_night', { plugin_id: 'core.mode' }), {})).toEqual({
			id: 'mode_night',
			instance: undefined,
			pluginId: undefined,
			hub: undefined
		});
	});
});
