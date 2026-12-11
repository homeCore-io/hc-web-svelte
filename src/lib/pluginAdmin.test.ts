import { afterEach, describe, expect, test, vi } from 'vitest';
import {
	conflictText,
	install,
	loadPublishers,
	previewRemoval,
	publisherConflict,
	publisherOf,
	publisherText,
	removalLists,
	replaceWarning,
	runtimesToChoose,
	updateAll
} from './pluginAdmin.js';

describe('updateAll', () => {
	afterEach(() => vi.unstubAllGlobals());
	test('one at a time, keeping a runtime, going on past a failure', async () => {
		const sent: { id: string; version?: string; runtime_id?: string; instance?: string }[] = [];
		let busy = false;
		vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
			if (url.includes('/placements'))
				return Response.json({
					placements: [{ runtime_id: 'pi', plugin_id: 'plugin.b', version: '1', placed_at: '' }]
				});
			expect(busy).toBe(false);
			busy = true;
			await new Promise((r) => setTimeout(r, 1));
			busy = false;
			const body = JSON.parse(String(init?.body));
			sent.push(body);
			return body.id === 'plugin.b'
				? Response.json({ error: 'signature mismatch' }, { status: 422 })
				: Response.json({
						installed: body.id,
						version: body.version,
						reinstall: false,
						activated: true
					});
		});
		const steps: string[] = [];
		const done = await updateAll(
			[
				{ id: 'plugin.a', name: 'A', version: '2' },
				{ id: 'plugin.b', name: 'B', version: '3' },
				{ id: 'plugin.c', name: 'C', version: '4' },
				// A copy: the package, and which copy it is.
				{ id: 'plugin.c-2', package: 'plugin.c', name: 'C 2', version: '4' }
			],
			(i, p) => steps.push(`${i}:${p.name}`)
		);
		expect(steps).toEqual(['0:A', '1:B', '2:C', '3:C 2']);
		// Each names the plugin it updates, so another publisher's package is
		// refused rather than added beside it.
		expect(sent).toEqual([
			{ id: 'plugin.a', version: '2', instance: 'plugin.a' },
			{ id: 'plugin.b', version: '3', runtime_id: 'pi', instance: 'plugin.b' },
			{ id: 'plugin.c', version: '4', instance: 'plugin.c' },
			{ id: 'plugin.c', version: '4', instance: 'plugin.c-2' }
		]);
		expect(done.map((d) => [d.plugin.id, !!d.error])).toEqual([
			['plugin.a', false],
			['plugin.b', true],
			['plugin.c', false],
			['plugin.c-2', false]
		]);
	});
});

describe('a package from another publisher (409)', () => {
	afterEach(() => vi.unstubAllGlobals());
	const conflictBody = {
		error: '`plugin.hue` is installed from homeCore (registry key `prod-1`); …',
		plugin_id: 'plugin.hue',
		installed_publisher: 'prod-1',
		offered_publisher: 'local',
		hint: 'repeat the request with replace_publisher: true to replace it on purpose'
	};

	test('is told apart from the runtime choice and other refusals', async () => {
		const answers = [
			Response.json(conflictBody, { status: 409 }),
			Response.json({ error: 'which runtime?', runtimes: ['pi', 'nas'] }, { status: 409 }),
			Response.json({ error: 'bad signature' }, { status: 422 })
		];
		vi.stubGlobal('fetch', async () => answers.shift()!);
		const conflict = await install('plugin.hue', '2.0.0');
		expect(publisherConflict(conflict, 'plugin.hue')).toEqual({
			pluginId: 'plugin.hue',
			installed: 'prod-1',
			offered: 'local'
		});
		expect(runtimesToChoose(conflict)).toEqual([]);
		const runtimes = await install('plugin.hue');
		expect(publisherConflict(runtimes)).toBeNull();
		expect(runtimesToChoose(runtimes)).toEqual(['pi', 'nas']);
		expect(publisherConflict(await install('plugin.hue'))).toBeNull();
	});

	test('names both publishers, and the replacement warns what it keeps', () => {
		const c = { pluginId: 'plugin.hue', installed: 'prod-1', offered: 'local' };
		const said = conflictText(c, 'Hue');
		expect(said).toContain('homeCore (registry key prod-1)');
		expect(said).toContain('an uploaded package');
		const warning = replaceWarning(c, 'Hue');
		expect(warning).toContain('settings, login and devices');
		expect(publisherText('declared')).toBe('homecore.toml (by hand)');
		expect(publisherText('')).toMatch(/not recorded/);
		expect(
			publisherOf({ publisher: 'prod-1', publisher_label: 'homeCore (registry key `prod-1`)' })
		).toBe('homeCore (registry key prod-1)');
		expect(publisherOf({ publisher: 'local' })).toBe('an uploaded package');
	});

	test('replacing it is the same install with replace_publisher, sent only when asked', async () => {
		const bodies: unknown[] = [];
		vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
			bodies.push(JSON.parse(String(init?.body)));
			return Response.json({
				installed: 'plugin.hue',
				version: '2.0.0',
				reinstall: true,
				activated: true
			});
		});
		await install('plugin.hue', '2.0.0');
		await install('plugin.hue', '2.0.0', undefined, true);
		expect(bodies).toEqual([
			{ id: 'plugin.hue', version: '2.0.0' },
			{ id: 'plugin.hue', version: '2.0.0', replace_publisher: true }
		]);
	});

	test('updating all never replaces a publisher, and says where to', async () => {
		vi.stubGlobal('fetch', async (url: string) =>
			url.includes('/placements')
				? Response.json({ placements: [] })
				: Response.json(conflictBody, { status: 409 })
		);
		const [done] = await updateAll([{ id: 'plugin.hue', name: 'Hue', version: '2.0.0' }]);
		expect(done?.error).toContain('an uploaded package');
		expect(done?.error).toContain('replace the publisher');
	});

	test('each plugin’s publisher comes from the full list', async () => {
		vi.stubGlobal('fetch', async () =>
			Response.json([
				{
					plugin_id: 'plugin.hue',
					publisher: 'prod-1',
					publisher_label: 'homeCore (registry key `prod-1`)'
				},
				{ plugin_id: 'plugin.mine', publisher: 'local', publisher_label: 'an uploaded package' },
				{ plugin_id: 'plugin.old' }
			])
		);
		const p = await loadPublishers();
		expect(Object.keys(p)).toEqual(['plugin.hue', 'plugin.mine']);
		expect(p['plugin.mine']?.publisher).toBe('local');
	});
});

describe('what uninstalling takes with it', () => {
	afterEach(() => vi.unstubAllGlobals());
	const preview = {
		plugin_id: 'plugin.hue',
		devices: [
			{ device_id: 'hue_2', name: 'Porch' },
			{ device_id: 'hue_1', name: 'Hall' },
			{ device_id: 'hue_3', name: '' }
		],
		automations: [
			{ id: 'r2', name: 'Porch at dusk', enabled: false },
			{ id: 'r1', name: 'Hall at night', enabled: true }
		]
	};

	test('is asked before anything, and listed: devices by name, automations turned off first', async () => {
		const urls: string[] = [];
		vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
			urls.push(`${init?.method ?? 'GET'} ${url}`);
			return Response.json(preview);
		});
		const p = await previewRemoval('plugin.hue');
		expect(urls).toEqual(['GET /api/v1/plugins/plugin.hue/removal']);
		expect(removalLists(p!)).toEqual([
			{ heading: 'Deletes 3 devices', items: ['Hall', 'hue_3', 'Porch'] },
			{
				heading: 'Turns off 1 automation that uses them',
				items: ['Hall at night', 'Porch at dusk (already off)']
			}
		]);
	});

	test('nothing to list when nothing goes; an older homeCore gives no preview', async () => {
		expect(removalLists({ plugin_id: 'p', devices: [], automations: [] })).toEqual([]);
		vi.stubGlobal('fetch', async () => new Response('Not Found', { status: 404 }));
		expect(await previewRemoval('plugin.hue')).toBeNull();
	});
});
