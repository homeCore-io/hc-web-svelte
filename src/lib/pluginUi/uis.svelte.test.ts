import { describe, expect, it } from 'vitest';
import { pluginUis, type PluginUi, type UiSlot } from './uis.svelte.js';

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
