import { describe, expect, it } from 'vitest';
import type { CoreDevice } from './devices.js';
import { kindsBy } from './pluginKinds.js';

const d = (plugin_id: string, device_type: string) =>
	({ device_id: `${plugin_id}.${device_type}`, plugin_id, device_type }) as unknown as CoreDevice;

describe('kindsBy', () => {
	it('names what a plugin holds, most of first', () => {
		const got = kindsBy([
			d('plugin.hue', 'scene'),
			d('plugin.hue', 'scene'),
			d('plugin.hue', 'scene'),
			d('plugin.hue', 'light'),
			d('plugin.hue', 'light'),
			d('plugin.hue', 'bridge')
		]);
		expect(got['plugin.hue']).toBe('Scenes, lights and bridge');
	});
	it('stops at three kinds and says there are more', () => {
		const got = kindsBy(
			['light', 'switch', 'lock', 'fan', 'cover'].map((t) => d('plugin.zwave', t))
		);
		expect(got['plugin.zwave']!.endsWith('and more')).toBe(true);
		expect(got['plugin.zwave']!.split(',').length).toBe(3);
	});
	it('leaves out devices no plugin holds', () => {
		expect(kindsBy([{ device_id: 'core.mode_night' } as unknown as CoreDevice])).toEqual({});
	});
});
