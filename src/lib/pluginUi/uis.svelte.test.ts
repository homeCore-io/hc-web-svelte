import { afterEach, describe, expect, it, vi } from 'vitest';
import { pluginUis, retryDelay, type PluginUi, type UiSlot } from './uis.svelte.js';

const ui = (slots: UiSlot[]): PluginUi => ({ slots }) as unknown as PluginUi;

describe("a plugin's own tabs", () => {
	it('are its plugin.tab slots, in its order', () => {
		pluginUis.byPlugin = {
			'plugin.zigbee': ui([
				{ slot: 'plugin.page', element: 'hc-z-page' },
				{ slot: 'plugin.tab', element: 'hc-z-groups', id: 'groups', label: 'Groups' },
				{ slot: 'plugin.tab', element: 'hc-z-network', id: 'network', label: ' Network ' }
			])
		};
		expect(pluginUis.tabs('plugin.zigbee').map((t) => [t.id, t.label, t.slot.element])).toEqual([
			['groups', 'Groups', 'hc-z-groups'],
			['network', 'Network', 'hc-z-network']
		]);
		expect(pluginUis.tabs('plugin.other')).toEqual([]);
		expect(pluginUis.tabs(undefined)).toEqual([]);
	});

	it("leave out one that takes the page's own name, repeats, or has no name", () => {
		pluginUis.byPlugin = {
			'plugin.x': ui([
				{ slot: 'plugin.tab', element: 'a', id: 'settings', label: 'Mine' },
				{ slot: 'plugin.tab', element: 'b', id: 'map', label: 'Map' },
				{ slot: 'plugin.tab', element: 'c', id: 'map', label: 'Again' },
				{ slot: 'plugin.tab', element: 'd', id: 'Bad Id', label: 'Bad' },
				{ slot: 'plugin.tab', element: 'e', id: 'quiet', label: ' ' },
				{ slot: 'plugin.tab', element: 'f', label: 'No id' }
			])
		};
		expect(pluginUis.tabs('plugin.x').map((t) => t.slot.element)).toEqual(['b']);
	});

	it('its settings screen is found like its page', () => {
		pluginUis.byPlugin = {
			'plugin.x': ui([{ slot: 'plugin.settings', element: 'hc-x-settings' }])
		};
		expect(pluginUis.find('plugin.x', 'plugin.settings')?.slot.element).toBe('hc-x-settings');
		expect(pluginUis.find('plugin.x', 'plugin.page')).toBeUndefined();
	});
});

describe('screens that did not load', () => {
	it('are tried again sooner at first, then handed over where something else can show', () => {
		expect([1, 2, 3, 4].map((n) => retryDelay(n, true))).toEqual([1500, 4000, 10_000, undefined]);
	});

	it('are tried for as long as it takes where nothing else can show', () => {
		expect([1, 2, 3, 4, 9].map((n) => retryDelay(n, false))).toEqual([
			1500, 4000, 10_000, 30_000, 30_000
		]);
	});
});

describe('reading which plugins have screens', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('asked five times at once, reads twice: now, and once more for what was said meanwhile', async () => {
		let asked = 0;
		let answer!: () => void;
		vi.stubGlobal(
			'fetch',
			vi.fn(() => {
				asked += 1;
				return new Promise<Response>((resolve) => {
					answer = () => resolve(new Response('[]', { status: 200 }));
				});
			})
		);
		const all = [1, 2, 3, 4, 5].map(() => pluginUis.load());
		expect(asked).toBe(1);
		answer();
		await vi.waitFor(() => expect(asked).toBe(2));
		answer();
		await Promise.all(all);
		expect(asked).toBe(2);
		expect(pluginUis.loaded).toBe(true);
	});
});
