/**
 * Pairing a screen as a display with a short code (D7).
 *
 * The tablet asks for a code and waits; an admin, on a device with a real
 * keyboard, sees the waiting screen in Settings → Displays, checks the code
 * and adds it. The display's key then goes straight to the waiting tablet and
 * is never shown to anyone. Held in memory only: a restart forgets every
 * waiting screen, and the tablet asks again.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';

/** No 0, O, 1, I or L: nothing to mistake when read off one screen and checked on another. */
export const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

export interface PairingOptions {
	/** How long a code is good for. */
	lifeMs: number;
	/** The most screens waiting at once. */
	cap: number;
	/** The most codes one address may ask for within `windowMs`. */
	perAddress: number;
	windowMs: number;
	now: () => number;
}

export const DEFAULTS: PairingOptions = {
	lifeMs: 10 * 60_000,
	cap: 20,
	perAddress: 6,
	windowMs: 10 * 60_000,
	now: () => Date.now()
};

/** A waiting screen, as an admin is shown it. */
export interface Waiting {
	code: string;
	agent: string;
	address: string;
	asked_at: string;
	expires_at: string;
}

interface Pair extends Waiting {
	secret: string;
	at: number;
	state: 'waiting' | 'approved' | 'refused';
	/** The display's key and name, held only until the tablet collects them. */
	key?: string;
	name?: string;
}

export type Started =
	| { ok: true; code: string; secret: string; expires_at: string }
	| { ok: false; status: number; error: string };

export type Polled =
	| { state: 'waiting'; code: string; expires_at: string }
	| { state: 'approved'; key: string; name: string }
	| { state: 'refused' }
	| { state: 'expired' };

/** `K7M 4QX`, `k7m-4qx` or `k7m4qx`, as the six characters kept. */
export function tidyCode(code: string): string {
	return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** The code as people read it: two groups of three. */
export function spokenCode(code: string): string {
	const c = tidyCode(code);
	return `${c.slice(0, 3)} ${c.slice(3)}`.trim();
}

function same(a: string, b: string): boolean {
	const x = Buffer.from(a);
	const y = Buffer.from(b);
	return x.length === y.length && timingSafeEqual(x, y);
}

function newCode(): string {
	// Bytes over the largest multiple of the alphabet's length are thrown away,
	// so every character is as likely as any other.
	const limit = 256 - (256 % ALPHABET.length);
	let out = '';
	while (out.length < CODE_LENGTH)
		for (const b of randomBytes(CODE_LENGTH * 2))
			if (b < limit && out.length < CODE_LENGTH) out += ALPHABET[b % ALPHABET.length];
	return out;
}

export function pairingStore(options: Partial<PairingOptions> = {}) {
	const o = { ...DEFAULTS, ...options };
	const pairs = new Map<string, Pair>();
	const asked = new Map<string, number[]>();

	function sweep() {
		const now = o.now();
		for (const [code, p] of pairs) if (now - p.at >= o.lifeMs) pairs.delete(code);
		for (const [address, times] of asked) {
			const kept = times.filter((t) => now - t < o.windowMs);
			if (kept.length) asked.set(address, kept);
			else asked.delete(address);
		}
	}

	/** Looked up without telling a near miss from a miss by how long it took. */
	function find(code: string): Pair | undefined {
		const want = tidyCode(code);
		let found: Pair | undefined;
		for (const p of pairs.values()) if (same(p.code, want)) found = p;
		return found;
	}

	return {
		/** A tablet asks for a code. */
		start(agent: string, address: string): Started {
			sweep();
			const times = asked.get(address) ?? [];
			if (times.length >= o.perAddress)
				return {
					ok: false,
					status: 429,
					error: 'This screen asked for too many codes. Wait a few minutes and try again.'
				};
			const waiting = [...pairs.values()].filter((p) => p.state === 'waiting');
			if (waiting.length >= o.cap)
				return {
					ok: false,
					status: 503,
					error:
						'Too many screens are waiting to be added. Add or refuse some in Settings, Displays.'
				};
			let code = newCode();
			while (pairs.has(code)) code = newCode();
			const at = o.now();
			const pair: Pair = {
				code,
				secret: randomBytes(32).toString('base64url'),
				agent: agent.slice(0, 300),
				address,
				at,
				asked_at: new Date(at).toISOString(),
				expires_at: new Date(at + o.lifeMs).toISOString(),
				state: 'waiting'
			};
			pairs.set(code, pair);
			asked.set(address, [...times, at]);
			return { ok: true, code, secret: pair.secret, expires_at: pair.expires_at };
		},

		/**
		 * The tablet asks how it stands, with the secret only it was given. An
		 * answer of approved or refused is given once, and the pairing is forgotten.
		 */
		poll(secret: string): Polled {
			sweep();
			let pair: Pair | undefined;
			for (const p of pairs.values()) if (same(p.secret, secret)) pair = p;
			if (!pair) return { state: 'expired' };
			if (pair.state === 'waiting')
				return { state: 'waiting', code: pair.code, expires_at: pair.expires_at };
			pairs.delete(pair.code);
			if (pair.state === 'approved' && pair.key !== undefined)
				return { state: 'approved', key: pair.key, name: pair.name ?? '' };
			return { state: 'refused' };
		},

		/** The screens waiting, oldest first, for an admin. Never their secrets. */
		waiting(): Waiting[] {
			sweep();
			return [...pairs.values()]
				.filter((p) => p.state === 'waiting')
				.sort((a, b) => a.at - b.at)
				.map(({ code, agent, address, asked_at, expires_at }) => ({
					code,
					agent,
					address,
					asked_at,
					expires_at
				}));
		},

		/** Whether this code is a screen still waiting. */
		isWaiting(code: string): boolean {
			sweep();
			return find(code)?.state === 'waiting';
		},

		/** An admin added it: the key waits for the tablet's next question. */
		approve(code: string, key: string, name: string): boolean {
			sweep();
			const pair = find(code);
			if (!pair || pair.state !== 'waiting') return false;
			pair.state = 'approved';
			// A fresh ten minutes to collect it, so a code approved at the last moment still lands.
			pair.at = o.now();
			pair.key = key;
			pair.name = name;
			return true;
		},

		/** An admin said it isn't theirs. */
		refuse(code: string): boolean {
			sweep();
			const pair = find(code);
			if (!pair || pair.state !== 'waiting') return false;
			pair.state = 'refused';
			return true;
		}
	};
}

export type PairingStore = ReturnType<typeof pairingStore>;

let shared: PairingStore | undefined;
/** The one store of this server. `HC_PAIR_LIFE_SECONDS` shortens a code's life, for trying expiry. */
export function pairing(): PairingStore {
	if (!shared) {
		const seconds = Number(process.env.HC_PAIR_LIFE_SECONDS);
		shared = pairingStore(
			Number.isFinite(seconds) && seconds > 0 ? { lifeMs: seconds * 1000 } : {}
		);
	}
	return shared;
}
