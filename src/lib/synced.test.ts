import { afterEach, describe, expect, it, vi } from 'vitest';
import { Synced } from './synced.svelte.js';
import { renameIds, renameMap } from './renames.js';

type Doc = { version: number; items?: string[] };
const push = (item: string) => (d: Doc) => ({ ...d, items: [...(d.items ?? []), item] });

/** A UI server that answers each PUT in turn: a status, or `'down'` for no answer. */
function server(answers: (number | 'down')[]) {
	const puts: Doc[] = [];
	let version = 0;
	vi.stubGlobal(
		'fetch',
		vi.fn(async (_url: string, init?: RequestInit) => {
			const body = JSON.parse(String(init?.body)) as Doc;
			puts.push(body);
			const answer = answers.shift() ?? 200;
			if (answer === 'down') throw new TypeError('network');
			if (answer !== 200) return new Response('{}', { status: answer });
			version += 1;
			return new Response(JSON.stringify({ ...body, version }), { status: 200 });
		})
	);
	return puts;
}

afterEach(() => vi.unstubAllGlobals());

describe('Synced', () => {
	it('keeps a change that failed to save, and saves it with the next', async () => {
		const puts = server(['down', 200]);
		const s = new Synced<Doc>('/ui/prefs', 'person');

		await s.change(push('a'));
		expect(s.trouble).not.toBeNull();
		expect(s.doc.items).toEqual(['a']);

		await s.change(push('b'));
		expect(puts.at(-1)?.items).toEqual(['a', 'b']);
		expect(s.saved.items).toEqual(['a', 'b']);
		expect(s.doc.items).toEqual(['a', 'b']);
		expect(s.trouble).toBeNull();
	});

	it('drops a change it has no right to make', async () => {
		server([403, 200]);
		const s = new Synced<Doc>('/ui/household', 'household');

		await s.change(push('a'));
		expect(s.trouble).toMatch(/Ask an admin/);
		expect(s.doc.items).toBeUndefined();

		await s.change(push('b'));
		expect(s.saved.items).toEqual(['b']);
	});

	it('saves changes made together in one go', async () => {
		const puts = server([200, 200]);
		const s = new Synced<Doc>('/ui/prefs', 'person');

		await Promise.all([s.change(push('a')), s.change(push('b'))]);
		expect(puts).toHaveLength(1);
		expect(s.saved.items).toEqual(['a', 'b']);
	});
});

describe('loading the document', () => {
	it('says it is missing when the server fails, and tries again until it answers', async () => {
		vi.useFakeTimers();
		const answers: (number | 'down')[] = ['down', 500, 200];
		const get = vi.fn(async () => {
			const a = answers.shift() ?? 200;
			if (a === 'down') throw new TypeError('network');
			if (a !== 200) return new Response('{}', { status: a });
			return new Response(JSON.stringify({ version: 4, items: ['saved'] }), { status: 200 });
		});
		vi.stubGlobal('fetch', get);
		const s = new Synced<Doc>('/ui/household', 'household');

		await s.load();
		expect(s.loaded).toBe(true);
		expect(s.missing).toBe(true);
		expect(s.doc.items).toBeUndefined();

		await vi.advanceTimersByTimeAsync(2_000);
		expect(s.missing).toBe(true);
		await vi.advanceTimersByTimeAsync(4_000);
		expect(s.missing).toBe(false);
		expect(s.doc.items).toEqual(['saved']);
		expect(get).toHaveBeenCalledTimes(3);
		vi.useRealTimers();
	});
	it('keeps one ask waiting however often it is loaded, and stops at a refusal', async () => {
		vi.useFakeTimers();
		const answers: number[] = [500, 500, 500, 403];
		const get = vi.fn(async () => new Response('{}', { status: answers.shift() ?? 403 }));
		vi.stubGlobal('fetch', get);
		const s = new Synced<Doc>('/ui/household', 'household');

		await s.load();
		await s.load();
		expect(get).toHaveBeenCalledTimes(2);
		// Both loads failed, but only one ask waits: the second load's.
		await vi.advanceTimersByTimeAsync(4_000);
		expect(get).toHaveBeenCalledTimes(3);
		await vi.advanceTimersByTimeAsync(8_000);
		expect(get).toHaveBeenCalledTimes(4);
		// Refused: no more asks.
		await vi.advanceTimersByTimeAsync(120_000);
		expect(get).toHaveBeenCalledTimes(4);
		expect(s.missing).toBe(true);
		vi.useRealTimers();
	});
});

// TRANSITION(plugin-identity): renamed device ids, read through a lens.
describe('following renamed device ids', () => {
	const map = renameMap([{ from: 'lutron_12', to: 'lutron.12' }]);
	const lens = (d: Doc) => renameIds(d, map);

	/** A UI server holding one document: GET answers it, PUT saves it. */
	function holding(doc: Doc) {
		let held = doc;
		const puts: Doc[] = [];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (_url: string, init?: RequestInit) => {
				if (init?.method === 'PUT') {
					const body = JSON.parse(String(init.body)) as Doc;
					puts.push(body);
					held = { ...body, version: held.version + 1 };
				}
				return new Response(JSON.stringify(held), { status: 200 });
			})
		);
		return puts;
	}

	it('rewrites the loaded document and saves it, once', async () => {
		const puts = holding({ version: 3, items: ['device:lutron_12', 'device:x'] });
		const s = new Synced<Doc>('/ui/prefs', 'person');
		await s.load();

		s.lens(lens, () => true);
		expect(s.doc.items).toEqual(['device:lutron.12', 'device:x']);
		await vi.waitFor(() => expect(s.saved.version).toBe(4));
		expect(puts).toEqual([{ version: 3, items: ['device:lutron.12', 'device:x'] }]);

		// The same lens again finds nothing left to change, and saves nothing.
		s.lens(lens, () => true);
		await new Promise((r) => setTimeout(r));
		expect(puts).toHaveLength(1);
	});

	it('reads through a lens set before loading, and saves what changed', async () => {
		const puts = holding({ version: 1, items: ['lutron_12'] });
		const s = new Synced<Doc>('/ui/prefs', 'person');
		s.lens(lens, () => true);
		await s.load();
		expect(s.doc.items).toEqual(['lutron.12']);
		await vi.waitFor(() => expect(puts).toHaveLength(1));
		expect(puts[0]?.items).toEqual(['lutron.12']);
	});

	it('only shows it, unsaved, for someone who may not write the house', async () => {
		const puts = holding({ version: 2, items: ['device:lutron_12'] });
		const s = new Synced<Doc>('/ui/house', 'house');
		await s.load();

		s.lens(lens, () => false);
		expect(s.doc.items).toEqual(['device:lutron.12']);
		await new Promise((r) => setTimeout(r));
		expect(puts).toEqual([]);
		expect(s.trouble).toBeNull();
	});

	it('saves nothing when nothing in it was renamed', async () => {
		const puts = holding({ version: 2, items: ['device:other'] });
		const s = new Synced<Doc>('/ui/prefs', 'person');
		await s.load();
		s.lens(lens, () => true);
		await new Promise((r) => setTimeout(r));
		expect(puts).toEqual([]);
	});
});
