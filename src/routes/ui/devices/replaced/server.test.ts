import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { RequestEvent } from '@sveltejs/kit';

const scopes = vi.hoisted(() => ({ list: ['devices:write'] }));
vi.mock('#lib/server/identity.js', () => ({
	whoIs: async () => ({
		ok: true,
		person: { id: SAM, username: 'sam', role: 'admin', scopes: scopes.list },
		setCookies: []
	})
}));
vi.mock('#server/session.js', () => ({
	resolveSession: async () => ({ token: 'a-token', setCookies: [] })
}));

import { docs } from '#lib/server/docs.js';
import { POST } from './+server.js';

const SAM = '11111111-1111-4111-8111-111111111111';
const ROOM = '4d0aea6f-28b9-5ac4-82e2-3ed66ac3ddb0';
const OLD = 'yolink.d88b4c01';
const NEW = 'zigbee.0x00124b0029a1';

/** What homeCore answers: how many places still name the old device, and whether the new one is there. */
let core: { count: number | null; there: boolean; asked: string[]; plugins?: unknown };
let dir: string;
let before: string | undefined;

const post = async (body: unknown) => {
	const res = await POST({
		request: new Request('http://app.test/ui/devices/replaced', {
			method: 'POST',
			headers: { 'content-type': 'application/json', cookie: 'hc=1' },
			body: JSON.stringify(body)
		}),
		url: new URL('http://app.test/ui/devices/replaced')
	} as unknown as RequestEvent as never);
	return { status: res.status, body: (await res.json()) as { changed?: number; error?: string } };
};

beforeEach(async () => {
	dir = await mkdtemp(path.join(tmpdir(), 'hc-replaced-'));
	before = process.env.HC_DATA_DIR;
	process.env.HC_DATA_DIR = dir;
	process.env.HC_CORE_URL = 'http://core.test';
	scopes.list = ['devices:write'];
	core = { count: 0, there: true, asked: [] };
	vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
		core.asked.push(`${url} ${new Headers(init?.headers).get('authorization')}`);
		if (url.endsWith('/uses?plugins=false'))
			return core.count === null
				? new Response('{}', { status: 500 })
				: Response.json({
						count: core.count,
						...(core.plugins ? { plugin_count: 1, plugins: core.plugins } : {})
					});
		return core.there ? Response.json({ device_id: NEW }) : new Response('{}', { status: 404 });
	});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	await docs().write('house', 'house', { roomTemperature: { [ROOM]: OLD }, icons: {} }, 0);
	await docs().write('person', SAM, { favourites: [`device:${OLD}`, 'scene:x'] }, 0);
	await docs().write('display', 'hall', { favourites: ['device:hue.lamp'] }, 0);
});

afterEach(async () => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	if (before === undefined) delete process.env.HC_DATA_DIR;
	else process.env.HC_DATA_DIR = before;
	await rm(dir, { recursive: true, force: true });
});

describe('POST /ui/devices/replaced', () => {
	it('points a favorite and a room’s temperature source at the device used instead', async () => {
		expect(await post({ from: OLD, to: NEW })).toEqual({ status: 200, body: { changed: 2 } });
		expect(core.asked).toEqual([
			`http://core.test/api/v1/devices/${OLD}/uses?plugins=false Bearer a-token`,
			`http://core.test/api/v1/devices/${NEW} Bearer a-token`
		]);
		const house = await docs().read('house', 'house');
		expect(house).toMatchObject({ roomTemperature: { [ROOM]: NEW }, icons: {}, version: 2 });
		const sam = await docs().read('person', SAM);
		expect(sam).toMatchObject({ favourites: [`device:${NEW}`, 'scene:x'], version: 2 });
		// One that never named it is not written again.
		expect(await docs().read('display', 'hall')).toMatchObject({ version: 1 });
	});

	it('changes nothing the second time', async () => {
		await post({ from: OLD, to: NEW });
		expect(await post({ from: OLD, to: NEW })).toEqual({ status: 200, body: { changed: 0 } });
		expect(await docs().read('house', 'house')).toMatchObject({ version: 2 });
	});

	it('follows once homeCore’s own places moved, whatever a plugin still names', async () => {
		// A thermostat kept the old sensor and the bridge could not be asked:
		// the app's pages still follow, since `count` is homeCore's own places.
		core.plugins = [
			{
				plugin_id: 'plugin.thermostat',
				asked: true,
				references: [{ id: 'office:sensor', device_id: OLD, where: 'Office thermostat, sensor' }]
			},
			{ plugin_id: 'plugin.matter', asked: false, reason: 'it is stopped', references: [] }
		];
		expect(await post({ from: OLD, to: NEW })).toEqual({ status: 200, body: { changed: 2 } });
	});

	it('leaves every document alone until homeCore says the replacement happened', async () => {
		core.count = 3;
		expect((await post({ from: OLD, to: NEW })).status).toBe(409);
		core = { count: 0, there: false, asked: [] };
		expect((await post({ from: OLD, to: NEW })).status).toBe(409);
		core = { count: null, there: true, asked: [] };
		expect((await post({ from: OLD, to: NEW })).status).toBe(502);
		expect(await docs().read('house', 'house')).toMatchObject({
			roomTemperature: { [ROOM]: OLD },
			version: 1
		});
		expect(await docs().read('person', SAM)).toMatchObject({
			favourites: [`device:${OLD}`, 'scene:x']
		});
	});

	it('refuses someone who may not change devices, and ids that are not two devices', async () => {
		expect((await post({ from: OLD, to: OLD })).status).toBe(400);
		expect((await post({ from: 'nope', to: NEW })).status).toBe(400);
		scopes.list = ['devices:read'];
		expect((await post({ from: OLD, to: NEW })).status).toBe(403);
		expect(core.asked).toEqual([]);
		expect(await docs().read('person', SAM)).toMatchObject({ version: 1 });
	});
});
