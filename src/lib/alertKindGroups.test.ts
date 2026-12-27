import { describe, expect, it } from 'vitest';
import { groupKinds } from './alertKindGroups.js';

const kind = (plugin_id: string, topic: string, enabled = true, quiet = false) => ({
	plugin_id,
	topic,
	enabled,
	quiet
});

describe('groupKinds', () => {
	const kinds = [
		kind('plugin.zwave', 'dead'),
		kind('plugin.hue', 'bridge', true),
		kind('plugin.hue', 'update', false),
		kind('plugin.hue', 'light', true, true),
		kind('plugin.zwave', 'battery', false, true)
	];
	const groups = groupKinds(kinds, (id) => id.replace('plugin.', '').toUpperCase());

	it('makes a group per plugin, by name, keeping the kinds in order', () => {
		expect(groups.map((g) => g.label)).toEqual(['HUE', 'ZWAVE']);
		expect(groups[0]!.kinds.map((k) => k.topic)).toEqual(['bridge', 'update', 'light']);
	});
	it('counts how each plugin is set: off wins over quiet', () => {
		expect([groups[0]!.alert, groups[0]!.quiet, groups[0]!.off]).toEqual([1, 1, 1]);
		expect([groups[1]!.alert, groups[1]!.quiet, groups[1]!.off]).toEqual([1, 0, 1]);
	});
	it('loses no kind', () => {
		expect(groups.flatMap((g) => g.kinds)).toHaveLength(kinds.length);
	});
	it('is empty for none', () => {
		expect(groupKinds([], (id) => id)).toEqual([]);
	});
});
