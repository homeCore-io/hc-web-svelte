import { describe, expect, it } from 'vitest';
import { ALPHABET, CODE_LENGTH, pairingStore, spokenCode, tidyCode } from './pairing.js';

function fresh(options: Parameters<typeof pairingStore>[0] = {}) {
	const clock = { at: 1_000_000 };
	const store = pairingStore({ now: () => clock.at, ...options });
	const start = (address = '10.0.0.5') => {
		const s = store.start('Mozilla/5.0 (iPad)', address);
		if (!s.ok) throw new Error(s.error);
		return s;
	};
	return { clock, store, start };
}

describe('pairing a screen as a display', () => {
	it('gives a six character code with nothing to mistake, and a long secret', () => {
		const { start } = fresh({ perAddress: 500, cap: 500 });
		for (let i = 0; i < 200; i++) {
			const s = start();
			expect(s.code).toHaveLength(CODE_LENGTH);
			for (const c of s.code) expect(ALPHABET).toContain(c);
			expect(s.code).not.toMatch(/[01OIL]/);
			expect(s.secret.length).toBeGreaterThanOrEqual(40);
		}
	});

	it('waits, then hands the key to the tablet once and forgets it', () => {
		const { store, start } = fresh();
		const s = start();
		expect(store.poll(s.secret)).toMatchObject({ state: 'waiting', code: s.code });
		expect(store.waiting()).toHaveLength(1);
		expect(store.approve(s.code, 'hc_sk_the_key', 'Kitchen panel')).toBe(true);
		expect(store.waiting()).toHaveLength(0);
		expect(store.poll(s.secret)).toEqual({
			state: 'approved',
			key: 'hc_sk_the_key',
			name: 'Kitchen panel'
		});
		// Single use: the key is gone, and so is the pairing.
		expect(store.poll(s.secret)).toEqual({ state: 'expired' });
		expect(store.approve(s.code, 'hc_sk_another', 'Again')).toBe(false);
	});

	it('never lists a secret or a key to the admin', () => {
		const { store, start } = fresh();
		const s = start();
		const listed = JSON.stringify(store.waiting());
		expect(listed).not.toContain(s.secret);
		expect(Object.keys(store.waiting()[0] ?? {}).sort()).toEqual(
			['address', 'agent', 'asked_at', 'code', 'expires_at'].sort()
		);
	});

	it('takes the code as people type it: any case, with a space or a dash', () => {
		const { store, start } = fresh();
		const s = start();
		const typed = `${s.code.slice(0, 3).toLowerCase()}-${s.code.slice(3).toLowerCase()}`;
		expect(store.isWaiting(` ${typed} `)).toBe(true);
		expect(store.refuse(typed)).toBe(true);
		expect(tidyCode('k7m 4qx')).toBe('K7M4QX');
		expect(spokenCode('k7m4qx')).toBe('K7M 4QX');
	});

	it('answers a wrong secret and a wrong code as it answers none', () => {
		const { store, start } = fresh();
		const s = start();
		expect(store.poll('not-the-secret')).toEqual({ state: 'expired' });
		expect(store.poll('')).toEqual({ state: 'expired' });
		// The code is not the secret: knowing what the screen shows gets nothing.
		expect(store.poll(s.code)).toEqual({ state: 'expired' });
		expect(store.approve('ZZZZZZ', 'hc_sk_x', 'x')).toBe(false);
		expect(store.refuse('')).toBe(false);
		expect(store.poll(s.secret)).toMatchObject({ state: 'waiting' });
	});

	it('tells a refused screen so, once', () => {
		const { store, start } = fresh();
		const s = start();
		expect(store.refuse(s.code)).toBe(true);
		expect(store.refuse(s.code)).toBe(false);
		expect(store.approve(s.code, 'hc_sk_x', 'x')).toBe(false);
		expect(store.poll(s.secret)).toEqual({ state: 'refused' });
		expect(store.poll(s.secret)).toEqual({ state: 'expired' });
	});

	it('ends a code after its life', () => {
		const { clock, store, start } = fresh({ lifeMs: 60_000 });
		const s = start();
		clock.at += 59_999;
		expect(store.isWaiting(s.code)).toBe(true);
		clock.at += 1;
		expect(store.isWaiting(s.code)).toBe(false);
		expect(store.waiting()).toEqual([]);
		expect(store.approve(s.code, 'hc_sk_x', 'x')).toBe(false);
		expect(store.poll(s.secret)).toEqual({ state: 'expired' });
	});

	it('gives a code approved at the last moment a fresh life to be collected', () => {
		const { clock, store, start } = fresh({ lifeMs: 60_000 });
		const s = start();
		clock.at += 59_000;
		expect(store.approve(s.code, 'hc_sk_late', 'Late')).toBe(true);
		clock.at += 30_000;
		expect(store.poll(s.secret)).toMatchObject({ state: 'approved', key: 'hc_sk_late' });
	});

	it('holds no more than its cap of waiting screens, and says why', () => {
		const { clock, store } = fresh({ cap: 3, perAddress: 100, lifeMs: 60_000 });
		for (let i = 0; i < 3; i++) expect(store.start('ua', `10.0.0.${i}`).ok).toBe(true);
		const over = store.start('ua', '10.0.0.9');
		expect(over).toMatchObject({ ok: false, status: 503 });
		expect(over.ok ? '' : over.error).toMatch(/Too many screens are waiting/);
		// Room again once they run out.
		clock.at += 60_000;
		expect(store.start('ua', '10.0.0.9').ok).toBe(true);
	});

	it('limits how many codes one address may ask for, and lets it ask again later', () => {
		const { clock, store } = fresh({ perAddress: 2, windowMs: 60_000, cap: 100 });
		expect(store.start('ua', '10.0.0.5').ok).toBe(true);
		expect(store.start('ua', '10.0.0.5').ok).toBe(true);
		const third = store.start('ua', '10.0.0.5');
		expect(third).toMatchObject({ ok: false, status: 429 });
		expect(third.ok ? '' : third.error).toMatch(/too many codes/);
		// Another address is not held back by it.
		expect(store.start('ua', '10.0.0.6').ok).toBe(true);
		clock.at += 60_000;
		expect(store.start('ua', '10.0.0.5').ok).toBe(true);
	});

	it('lists the waiting screens oldest first with what the admin is shown', () => {
		const { clock, store } = fresh();
		const a = store.start('Mozilla/5.0 (iPad)', '10.0.0.5');
		clock.at += 5_000;
		const b = store.start('Mozilla/5.0 (Android)', '10.0.0.6');
		expect(store.waiting().map((w) => w.code)).toEqual([a.ok && a.code, b.ok && b.code]);
		expect(store.waiting()[0]).toMatchObject({
			agent: 'Mozilla/5.0 (iPad)',
			address: '10.0.0.5',
			asked_at: new Date(1_000_000).toISOString(),
			expires_at: new Date(1_000_000 + 600_000).toISOString()
		});
	});

	it('keeps a very long browser name short', () => {
		const { store } = fresh();
		store.start('x'.repeat(5000), '10.0.0.5');
		expect(store.waiting()[0]?.agent).toHaveLength(300);
	});
});
