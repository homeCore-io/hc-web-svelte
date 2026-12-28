import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A page by hand: whether it's hidden, and the sockets it opens.
class Doc extends EventTarget {
	hidden = false;
	get visibilityState() {
		return this.hidden ? 'hidden' : 'visible';
	}
	show(shown: boolean) {
		this.hidden = !shown;
		this.dispatchEvent(new Event('visibilitychange'));
	}
}
class Sock {
	static made: Sock[] = [];
	onopen: (() => void) | null = null;
	onmessage: ((m: { data: string }) => void) | null = null;
	onclose: (() => void) | null = null;
	closed = false;
	constructor(public url: string) {
		Sock.made.push(this);
	}
	close() {
		this.closed = true;
		this.onclose?.();
	}
	frame(f: unknown) {
		this.onmessage?.({ data: JSON.stringify(f) });
	}
}

let doc: Doc;
let win: EventTarget;
const fresh = async () => {
	vi.resetModules();
	return (await import('./live.svelte.js')).live;
};
const last = () => Sock.made[Sock.made.length - 1]!;

beforeEach(() => {
	vi.useFakeTimers();
	Sock.made = [];
	doc = new Doc();
	vi.stubGlobal('document', doc);
	win = new EventTarget();
	vi.stubGlobal('window', win);
	vi.stubGlobal('location', { href: 'http://home.test/' });
	vi.stubGlobal('sessionStorage', { getItem: () => 'tab1', setItem: () => {} });
	vi.stubGlobal('WebSocket', Sock);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('whether the house comes on connect', () => {
	it('yes when the first frame is a snapshot, and from then on at once', async () => {
		const live = await fresh();
		live.start();
		const said = live.snapshotWithin(8000);
		last().onopen?.();
		last().frame({ type: 'snapshot', devices: [] });
		await expect(said).resolves.toBe(true);
		await expect(live.snapshotWithin(1)).resolves.toBe(true);
		live.stop();
	});

	it('no when the first frame is something else: a homeCore from before H2', async () => {
		const live = await fresh();
		live.start();
		const said = live.snapshotWithin(8000);
		last().frame({ type: 'device_state_changed', device_id: 'a.b' });
		await expect(said).resolves.toBe(false);
		live.stop();
	});

	it('no when the first connection fails, or nothing comes in time', async () => {
		let live = await fresh();
		live.start();
		let said = live.snapshotWithin(8000);
		last().onclose?.();
		await expect(said).resolves.toBe(false);
		live.stop();

		live = await fresh();
		live.start();
		said = live.snapshotWithin(8000);
		vi.advanceTimersByTime(8000);
		await expect(said).resolves.toBe(false);
		live.stop();
	});
});

describe('a tab nobody looks at', () => {
	it('lets go after five minutes hidden and reconnects when shown', async () => {
		const live = await fresh();
		live.start();
		const first = last();
		first.onopen?.();
		doc.show(false);
		vi.advanceTimersByTime(4 * 60_000);
		expect(first.closed).toBe(false);
		vi.advanceTimersByTime(60_000);
		expect(first.closed).toBe(true);
		expect(live.state).toBe('offline');
		// Parked: no retries while hidden.
		vi.advanceTimersByTime(10 * 60_000);
		expect(Sock.made).toHaveLength(1);
		doc.show(true);
		expect(Sock.made).toHaveLength(2);
		expect(live.connection).toBe(2);
		live.stop();
	});

	it('keeps listening when shown again before then', async () => {
		const live = await fresh();
		live.start();
		doc.show(false);
		vi.advanceTimersByTime(4 * 60_000);
		doc.show(true);
		vi.advanceTimersByTime(10 * 60_000);
		expect(last().closed).toBe(false);
		expect(Sock.made).toHaveLength(1);
		live.stop();
	});
});

describe('a page left for another', () => {
	// Kept whole by the browser to come back to, it would keep its connection.
	const leave = () => win.dispatchEvent(new Event('pagehide'));
	const comeBack = (persisted: boolean) =>
		win.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));

	it('lets go at once, and does not try again while it is kept', async () => {
		const live = await fresh();
		live.start();
		const first = last();
		first.onopen?.();
		leave();
		expect(first.closed).toBe(true);
		vi.advanceTimersByTime(10 * 60_000);
		expect(Sock.made).toHaveLength(1);
		live.stop();
	});

	it('connects again when it is come back to', async () => {
		const live = await fresh();
		live.start();
		last().onopen?.();
		leave();
		comeBack(true);
		expect(Sock.made).toHaveLength(2);
		expect(last().closed).toBe(false);
		live.stop();
	});

	it('a first showing is not a return: no second connection', async () => {
		const live = await fresh();
		live.start();
		comeBack(false);
		expect(Sock.made).toHaveLength(1);
		live.stop();
	});
});

describe('reconnecting', () => {
	it('waits between half and all of the backoff, so screens don’t knock at once', async () => {
		const live = await fresh();
		vi.spyOn(Math, 'random').mockReturnValue(0);
		live.start();
		last().onclose?.();
		vi.advanceTimersByTime(499);
		expect(Sock.made).toHaveLength(1);
		vi.advanceTimersByTime(1);
		expect(Sock.made).toHaveLength(2);
		vi.spyOn(Math, 'random').mockReturnValue(0.999);
		last().onclose?.();
		vi.advanceTimersByTime(1990);
		expect(Sock.made).toHaveLength(2);
		vi.advanceTimersByTime(10);
		expect(Sock.made).toHaveLength(3);
		live.stop();
	});
});
