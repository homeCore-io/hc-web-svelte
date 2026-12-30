import { describe, expect, it } from 'vitest';
import { forwardHeaders, forwardedFor, isCorePath, mayForward, originAllowed } from './proxy.js';

describe('what is passed through to homeCore', () => {
	it('is everything under /api/v1, and nothing else', () => {
		expect(isCorePath('/api/v1/devices')).toBe(true);
		expect(isCorePath('/api/v1?x=1')).toBe(true);
		expect(isCorePath('/api/v1')).toBe(true);
		expect(isCorePath('/api/v10')).toBe(false);
		expect(isCorePath('/ui/me')).toBe(false);
		expect(isCorePath('/')).toBe(false);
	});
});

describe('a request from somewhere else', () => {
	const at = { host: 'home.local:3000' };
	it('may read', () => {
		expect(originAllowed('GET', { ...at, origin: 'https://evil.example' })).toBe(true);
	});
	it('may not change anything', () => {
		expect(originAllowed('POST', { ...at, origin: 'https://evil.example' })).toBe(false);
		expect(originAllowed('PATCH', { ...at, origin: 'not a url' })).toBe(false);
	});
	it('is not refused when it is this origin, or not from a browser page at all', () => {
		expect(originAllowed('POST', { ...at, origin: 'http://home.local:3000' })).toBe(true);
		expect(originAllowed('POST', at)).toBe(true);
	});
});

describe('the headers homeCore gets', () => {
	it('carry the session token, and never the browser cookies', () => {
		const out = forwardHeaders(
			{
				cookie: 'hc_at=secret',
				accept: 'application/json',
				host: 'home.local',
				connection: 'keep-alive'
			},
			'tok',
			'192.168.1.50:8080'
		);
		expect(out).toEqual({
			accept: 'application/json',
			host: '192.168.1.50:8080',
			authorization: 'Bearer tok'
		});
	});
	it('keep a credential the caller brought', () => {
		expect(forwardHeaders({ authorization: 'Bearer mine' }, 'tok', 'c').authorization).toBe(
			'Bearer mine'
		);
	});
});

describe('who homeCore is told is asking', () => {
	// homeCore allows each caller five sign-ins a minute. Told nothing, it saw
	// this server as the only caller, and one person's wrong passwords locked
	// the whole house out.
	it('is the address the request came from', () => {
		expect(forwardedFor(undefined, '192.168.1.23')).toBe('192.168.1.23');
		expect(forwardedFor(undefined, '::ffff:192.168.1.23')).toBe('192.168.1.23');
		expect(forwardedFor(undefined, 'fd00::7')).toBe('fd00::7');
	});
	it('always ends in that address, whatever the request claimed', () => {
		// homeCore reads from the right and stops at the first address it does
		// not trust, so a made-up entry on the left moves nobody's count.
		expect(forwardedFor('1.2.3.4', '192.168.1.23')).toBe('1.2.3.4, 192.168.1.23');
		expect(forwardedFor(['1.2.3.4, 5.6.7.8', '9.9.9.9'], '127.0.0.1')).toBe(
			'1.2.3.4, 5.6.7.8, 9.9.9.9, 127.0.0.1'
		);
	});
	it('drops what is not an address, and keeps only the nearest few', () => {
		expect(forwardedFor('unknown, <script>, 10.0.0.5\r\nx: y, 10.0.0.6', '10.0.0.1')).toBe(
			'10.0.0.6, 10.0.0.1'
		);
		const long = Array.from({ length: 40 }, (_, i) => `10.0.0.${i}`).join(', ');
		const got = (forwardedFor(long, '10.0.1.1') ?? '').split(', ');
		expect(got).toHaveLength(10);
		expect(got.at(-1)).toBe('10.0.1.1');
		expect(got.at(-2)).toBe('10.0.0.39');
	});
	it("is left out when the connection has no address, never the request's own word", () => {
		expect(forwardedFor('1.2.3.4', undefined)).toBeUndefined();
		expect(forwardedFor('1.2.3.4', '')).toBeUndefined();
		expect(forwardHeaders({ 'x-forwarded-for': '1.2.3.4' }, undefined, 'c')).toEqual({
			host: 'c'
		});
	});
	it('goes on every request passed through', () => {
		expect(
			forwardHeaders({ 'x-forwarded-for': '1.2.3.4' }, undefined, 'c', '192.168.1.23')
		).toEqual({ host: 'c', 'x-forwarded-for': '1.2.3.4, 192.168.1.23' });
	});
});

describe('a request with no credential', () => {
	// homeCore makes whitelisted addresses admin with no token, and every
	// request through the UI server comes from its address — so anonymous
	// requests must stop here, or anybody who can reach the UI server is admin.
	it('is not passed on', () => {
		expect(mayForward('/api/v1/devices', false)).toBe(false);
		expect(mayForward('/api/v1/events/stream', false)).toBe(false);
	});
	it('is passed on only to sign in', () => {
		expect(mayForward('/api/v1/auth/login', false)).toBe(true);
		expect(mayForward('/api/v1/auth/refresh?x', false)).toBe(true);
	});
	it('is judged by homeCore once it carries one', () => {
		expect(mayForward('/api/v1/devices', true)).toBe(true);
	});

	it('a webhook passes without a credential — POST, one plain segment, nothing else', () => {
		expect(mayForward('/api/v1/webhooks/garage-k3x9', false, 'POST')).toBe(true);
		expect(mayForward('/api/v1/webhooks/door.open?who=ifttt', false, 'POST')).toBe(true);
		// Read, or anything but a webhook: refused as before.
		expect(mayForward('/api/v1/webhooks/garage-k3x9', false, 'GET')).toBe(false);
		expect(mayForward('/api/v1/devices', false, 'POST')).toBe(false);
		// Nothing that climbs out of webhooks/ or spells it in escapes.
		for (const sneaky of [
			'/api/v1/webhooks/../system/restart',
			'/api/v1/webhooks/..',
			'/api/v1/webhooks/.',
			'/api/v1/webhooks/a/../../system/restart',
			'/api/v1/webhooks/%2e%2e/system/restart',
			'/api/v1/webhooks/a%2F..%2Fsystem',
			'/api/v1/webhooks/',
			'/api/v1/webhooksx/a'
		])
			expect(mayForward(sneaky, false, 'POST'), sneaky).toBe(false);
	});
});
