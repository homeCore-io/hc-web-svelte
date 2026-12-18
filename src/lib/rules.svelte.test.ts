import { describe, expect, it, vi } from 'vitest';

// The stream by hand: which connection it's on, and the frames it brings.
const stream = { connection: 1, hear: (_f: unknown) => {} };
vi.mock('./live.svelte.js', () => ({
	live: {
		get connection() {
			return stream.connection;
		},
		listen: (fn: (f: unknown) => void) => {
			stream.hear = fn;
			return () => {};
		}
	}
}));
const loadRules = vi.fn(async () => [{ id: 'r1', name: 'Porch at dusk' }]);
vi.mock('./uses.js', () => ({ loadRules: () => loadRules() }));

const { liveRules } = await import('./rules.svelte.js');

describe('rules kept current across the stream', () => {
	it('reads again after a reconnect or a fall behind, not for the connect it was read on', () => {
		liveRules.start();
		expect(loadRules).toHaveBeenCalledTimes(1);
		stream.hear({ type: 'snapshot' });
		expect(loadRules).toHaveBeenCalledTimes(1);
		stream.hear({ type: 'snapshot', missed: 40 });
		expect(loadRules).toHaveBeenCalledTimes(2);
		stream.connection = 2;
		stream.hear({ type: 'snapshot' });
		expect(loadRules).toHaveBeenCalledTimes(3);
		stream.hear({ type: 'snapshot' });
		expect(loadRules).toHaveBeenCalledTimes(3);
	});
});
