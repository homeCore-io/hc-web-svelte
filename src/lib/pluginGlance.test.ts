import { describe, expect, it } from 'vitest';
import type { CoreDevice } from './devices.js';
import { fitDots, glanceBy, type Seen } from './pluginGlance.js';

const dev = (
	id: string,
	plugin: string | undefined,
	seen: Partial<Seen>
): CoreDevice & { seen: Seen } =>
	({
		device_id: id,
		name: id,
		plugin_id: plugin,
		available: seen.available ?? true,
		attributes: {},
		seen: {
			kind: 'light',
			name: id,
			icon: 'light',
			tone: 'off',
			available: true,
			low: false,
			...seen
		}
	}) as CoreDevice & { seen: Seen };
const see = (d: CoreDevice) => (d as CoreDevice & { seen: Seen }).seen;

describe('glanceBy', () => {
	const list = [
		dev('a', 'plugin.x', { tone: 'on' }),
		dev('b', 'plugin.x', { tone: 'off' }),
		dev('c', 'plugin.x', { available: false }),
		dev('d', 'plugin.x', { kind: 'scene', icon: 'scene' }),
		dev('e', 'plugin.x', { kind: 'sensor', icon: 'water', tone: 'alert', low: true }),
		dev('f', 'plugin.y', { kind: 'sensor', icon: 'thermometer', tone: 'neutral' }),
		dev('g', undefined, {})
	];
	const g = glanceBy(list, see);

	it('counts every device, and leaves scenes out of the dots', () => {
		expect(g['plugin.x']!.total).toBe(5);
		expect(g['plugin.x']!.scenes).toBe(1);
		expect(g['plugin.x']!.dots).toHaveLength(4);
		expect(Object.keys(g)).toEqual(['plugin.x', 'plugin.y']);
	});
	it('puts trouble first', () => {
		expect(g['plugin.x']!.dots.map((d) => d.tone)).toEqual(['gone', 'alert', 'on', 'off']);
	});
	it('says what is on, what needs a look and what does not answer', () => {
		expect(g['plugin.x']!.words).toBe(
			'1 on · 1 needs a look · 1 not answering · 1 low battery · 1 scene'
		);
		expect(g['plugin.y']!.words).toBe('All answering');
	});
	it('takes the symbol of the kind it has most of', () => {
		expect(g['plugin.x']!.icon).toBe('light');
		expect(g['plugin.y']!.icon).toBe('thermometer');
	});
});

describe('fitDots', () => {
	const dots = Array.from({ length: 10 }, (_, i) => ({
		id: `${i}`,
		name: `${i}`,
		tone: 'off' as const
	}));
	it('shows them all when they fit', () => {
		expect(fitDots(dots, 10)).toEqual({ shown: dots, more: 0 });
	});
	it('keeps a place for the count of the rest', () => {
		const f = fitDots(dots, 6);
		expect(f.shown).toHaveLength(5);
		expect(f.more).toBe(5);
	});
});
