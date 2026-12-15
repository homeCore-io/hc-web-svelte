import { beforeEach, describe, expect, it, vi } from 'vitest';

// What the host sends the plugin's settings: a stand-in for the app's calls.
const admin = vi.hoisted(() => ({
	saveConfig: vi.fn(),
	loadConfig: vi.fn(),
	lifecycle: vi.fn(),
	runAction: vi.fn(),
	answerAction: vi.fn()
}));
vi.mock('../pluginAdmin.js', () => admin);
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://app/') } }));

const { createHost } = await import('./host.svelte.js');

beforeEach(() => vi.clearAllMocks());

describe('config', () => {
	it('patch writes some fields of one section', async () => {
		admin.saveConfig.mockResolvedValue({ ok: true, data: { ok: true } });
		const r = await createHost('plugin.hue').config.patch('hue', { poll_secs: 5 });
		expect(r).toEqual({ ok: true, data: undefined });
		expect(admin.saveConfig).toHaveBeenCalledWith('plugin.hue', {
			patch: { hue: { poll_secs: 5 } }
		});
	});

	it('replaceTables sends the whole array of tables', async () => {
		admin.saveConfig.mockResolvedValue({ ok: true, data: { ok: true } });
		const items = [
			{ name: 'Hue Bridge', host: '10.0.0.2', app_key: '********' },
			{ name: 'Hue Bridge', host: '10.0.0.3', app_key: 'new' }
		];
		const r = await createHost('plugin.hue').config.replaceTables!('bridges', items);
		expect(r).toEqual({ ok: true, data: undefined });
		expect(admin.saveConfig).toHaveBeenCalledWith('plugin.hue', {
			array_of_tables: { section: 'bridges', items }
		});
	});

	it('replaceTables passes on what went wrong', async () => {
		admin.saveConfig.mockResolvedValue({ ok: false, error: 'not allowed' });
		const r = await createHost('plugin.hue').config.replaceTables!('bridges', []);
		expect(r.ok).toBe(false);
		expect(r).toMatchObject({ error: 'not allowed' });
	});
});
