import { describe, expect, it, vi } from 'vitest';
import {
	askedAgo,
	becomeDisplay,
	codeFrom,
	inOrder,
	leftOf,
	ranOut,
	setupAddress,
	spoken,
	type WaitingScreen
} from './pairing.js';

const at = Date.parse('2026-12-25T12:00:00Z');
const screen = (code: string): WaitingScreen => ({
	code,
	agent: '',
	address: '10.0.0.5',
	asked_at: new Date(at).toISOString(),
	expires_at: new Date(at + 600_000).toISOString()
});

describe('pairing wording', () => {
	it('says a code in two groups', () => {
		expect(spoken('K7M4QX')).toBe('K7M 4QX');
		expect(spoken('k7m-4qx')).toBe('K7M 4QX');
	});
	it('reads a code from a link, or none', () => {
		expect(codeFrom('k7m4qx')).toBe('K7M4QX');
		expect(codeFrom('K7M 4QX')).toBe('K7M4QX');
		expect(codeFrom('K7M')).toBeUndefined();
		expect(codeFrom(null)).toBeUndefined();
	});
	it('counts a code down and knows when it ran out', () => {
		const until = new Date(at + 582_000).toISOString();
		expect(leftOf(until, at)).toBe('9:42');
		expect(leftOf(until, at + 580_000)).toBe('0:02');
		expect(leftOf(until, at + 900_000)).toBe('0:00');
		expect(leftOf(undefined, at)).toBe('0:00');
		expect(ranOut(until, at)).toBe(false);
		expect(ranOut(until, at + 582_000)).toBe(true);
		expect(ranOut(undefined, at)).toBe(true);
	});
	it('says how long a screen has waited', () => {
		const asked = new Date(at).toISOString();
		expect(askedAgo(asked, at + 4_000)).toBe('just now');
		expect(askedAgo(asked, at + 40_000)).toBe('40 s ago');
		expect(askedAgo(asked, at + 185_000)).toBe('3 min ago');
	});
	it('puts the screen a link named first and keeps the rest in order', () => {
		const list = [screen('AAAAAA'), screen('BBBBBB'), screen('CCCCCC')];
		expect(inOrder(list, 'CCCCCC').map((w) => w.code)).toEqual(['CCCCCC', 'AAAAAA', 'BBBBBB']);
		expect(inOrder(list, undefined)).toBe(list);
		expect(inOrder(list, 'ZZZZZZ').map((w) => w.code)).toEqual(['AAAAAA', 'BBBBBB', 'CCCCCC']);
	});
	it('names the address a tablet opens', () => {
		expect(setupAddress('http://10.0.10.150:3001')).toBe('http://10.0.10.150:3001/display');
	});
});

describe('making this screen a display', () => {
	const reply = (status: number, body: unknown) =>
		new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
	function sender(answers: Record<string, Response | null>) {
		const calls: { url: string; method: string; body: unknown }[] = [];
		const send = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
			calls.push({
				url: String(url),
				method: init?.method ?? 'GET',
				body: JSON.parse(String(init?.body))
			});
			const a = answers[String(url)];
			if (a === null || a === undefined) throw new Error('no answer');
			return a;
		}) as unknown as typeof fetch;
		return { send, calls };
	}

	it('makes the display, keeps its pages, then enrolls, in that order', async () => {
		const { send, calls } = sender({
			'/api/v1/displays': reply(200, { id: 'd1', token: 'hc_sk_made' }),
			'/ui/displays/d1': reply(200, { version: 1 }),
			'/ui/display/enroll': reply(200, { display: {} })
		});
		expect(await becomeDisplay('Hall', ['home', 'scenes'], send)).toEqual({ ok: true });
		expect(calls).toEqual([
			{ url: '/api/v1/displays', method: 'POST', body: { name: 'Hall' } },
			{ url: '/ui/displays/d1', method: 'PUT', body: { pages: ['home', 'scenes'], version: 0 } },
			{ url: '/ui/display/enroll', method: 'POST', body: { key: 'hc_sk_made' } }
		]);
	});
	it('says homeCore’s reason when the display is not made, and goes no further', async () => {
		const { send, calls } = sender({ '/api/v1/displays': reply(403, { error: 'Not allowed.' }) });
		expect(await becomeDisplay('Hall', ['home'], send)).toEqual({
			ok: false,
			error: 'Not allowed.'
		});
		expect(calls).toHaveLength(1);
	});
	it('does not enroll when the pages could not be kept, and names what was made', async () => {
		const { send, calls } = sender({
			'/api/v1/displays': reply(200, { id: 'd1', token: 'hc_sk_made' }),
			'/ui/displays/d1': null
		});
		const done = await becomeDisplay('Hall', ['home'], send);
		expect(done).toMatchObject({ ok: false, made: 'd1' });
		expect(done.ok ? '' : done.error).toMatch(/Hall was made, but its pages could not be kept/);
		expect(calls.map((c) => c.url)).toEqual(['/api/v1/displays', '/ui/displays/d1']);
	});
	it('says why when this screen could not become the display', async () => {
		const { send } = sender({
			'/api/v1/displays': reply(200, { id: 'd1', token: 'hc_sk_made' }),
			'/ui/displays/d1': reply(200, { version: 1 }),
			'/ui/display/enroll': reply(502, { error: 'homeCore is not answering.' })
		});
		const done = await becomeDisplay('Hall', ['home'], send);
		expect(done.ok ? '' : done.error).toMatch(
			/this screen could not become it: homeCore is not answering\./
		);
	});
});
