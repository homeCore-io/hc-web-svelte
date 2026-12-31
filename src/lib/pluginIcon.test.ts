import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import PluginIcon from './components/plugins/PluginIcon.svelte';
import { iconShown, pluginIconUrls } from './pluginIcon.js';

describe('pluginIconUrls', () => {
	it('uses an installed plugin’s own icon, by its version', () => {
		expect(
			pluginIconUrls(
				{ plugin_id: 'plugin.zwave-2', has_icon: true, installed_version: '0.2.9' },
				{ id: 'plugin.zwave', has_icon: true }
			)
		).toEqual({ light: '/api/v1/plugins/plugin.zwave-2/icon?theme=light&v=0.2.9' });
		expect(
			pluginIconUrls({ plugin_id: 'plugin.a', has_icon: true, has_icon_dark: true }, null)
		).toEqual({
			light: '/api/v1/plugins/plugin.a/icon?theme=light',
			dark: '/api/v1/plugins/plugin.a/icon?theme=dark'
		});
	});

	it('uses the registry’s for a plugin without one of its own', () => {
		// On a runtime, say: homeCore holds no package for it.
		expect(
			pluginIconUrls(
				{ plugin_id: 'plugin.matter', has_icon: false },
				{
					id: 'plugin.matter',
					has_icon: true,
					has_icon_dark: true,
					icon: { sha256: 'abcdef0123456789' },
					icon_dark: { sha256: '9876543210fedcba' }
				}
			)
		).toEqual({
			light: '/api/v1/plugins/catalog/plugin.matter/icon?theme=light&v=abcdef012345',
			dark: '/api/v1/plugins/catalog/plugin.matter/icon?theme=dark&v=9876543210fe'
		});
		expect(pluginIconUrls(null, { id: 'plugin.b', has_icon: true })).toEqual({
			light: '/api/v1/plugins/catalog/plugin.b/icon?theme=light'
		});
	});

	it('has none when neither does, or from a homeCore before icons', () => {
		expect(pluginIconUrls({ plugin_id: 'plugin.a' }, { id: 'plugin.a' })).toBeNull();
		expect(pluginIconUrls(null, undefined)).toBeNull();
		// A dark one alone is not an icon.
		expect(pluginIconUrls({ plugin_id: 'plugin.a', has_icon_dark: true }, null)).toBeNull();
	});
});

describe('iconShown', () => {
	const icon = { light: '/l', dark: '/d' };

	it('shows what loads', () => {
		expect(iconShown(icon, new Set())).toEqual(icon);
		expect(iconShown({ light: '/l' }, new Set())).toEqual({ light: '/l' });
	});

	it('drops a dark picture that failed, and keeps the usual one', () => {
		expect(iconShown(icon, new Set(['/d']))).toEqual({ light: '/l' });
	});

	it('falls back to the usual symbol when the picture failed, or there is none', () => {
		expect(iconShown(icon, new Set(['/l']))).toBeNull();
		expect(iconShown(null, new Set())).toBeNull();
		expect(iconShown(undefined, new Set())).toBeNull();
	});
});

describe('PluginIcon', () => {
	it('draws the picture as an img, both themes when there are two', () => {
		const { body } = render(PluginIcon, { props: { icon: { light: '/l.svg', dark: '/d.svg' } } });
		expect(body).toContain('<img');
		expect(body).toContain('src="/l.svg"');
		expect(body).toContain('src="/d.svg"');
		expect(body).not.toContain('<svg');
	});

	it('draws the usual plug when there is no icon', () => {
		const { body } = render(PluginIcon, { props: { icon: null } });
		expect(body).not.toContain('<img');
		expect(body).toContain('<svg');
	});
});
