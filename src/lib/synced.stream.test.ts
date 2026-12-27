import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The change stream is a request that never ends, and a browser gives one
 * address six of those over plain http, across all its tabs. A hidden tab
 * lets its stream go, and catches up when it is looked at again.
 */
type Doc = { version: number };

class FakeSource {
	static open: FakeSource[] = [];
	closed = false;
	constructor(public url: string) {
		FakeSource.open.push(this);
	}
	addEventListener() {}
	close() {
		this.closed = true;
		FakeSource.open = FakeSource.open.filter((s) => s !== this);
	}
}

let hidden = false;
let onVisibility: (() => void) | undefined;
let gets = 0;

beforeEach(() => {
	vi.useFakeTimers();
	vi.resetModules();
	FakeSource.open = [];
	hidden = false;
	gets = 0;
	vi.stubGlobal('EventSource', FakeSource);
	vi.stubGlobal('document', {
		get hidden() {
			return hidden;
		},
		addEventListener: (_: string, f: () => void) => (onVisibility = f)
	});
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => {
			gets += 1;
			return new Response(JSON.stringify({ version: gets } satisfies Doc), { status: 200 });
		})
	);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const show = (is: boolean) => {
	hidden = !is;
	onVisibility?.();
};

describe('the change stream and hidden tabs', () => {
	it('lets go a while after the tab is hidden, not at once', async () => {
		const { Synced, LET_GO_AFTER } = await import('./synced.svelte.js');
		await new Synced<Doc>('/ui/prefs', 'person').load();
		expect(FakeSource.open).toHaveLength(1);

		show(false);
		vi.advanceTimersByTime(LET_GO_AFTER - 1);
		expect(FakeSource.open).toHaveLength(1);
		vi.advanceTimersByTime(1);
		expect(FakeSource.open).toHaveLength(0);
	});

	it('keeps it when the tab is looked at again in time', async () => {
		const { Synced, LET_GO_AFTER } = await import('./synced.svelte.js');
		await new Synced<Doc>('/ui/prefs', 'person').load();
		show(false);
		vi.advanceTimersByTime(LET_GO_AFTER / 2);
		show(true);
		vi.advanceTimersByTime(LET_GO_AFTER);
		expect(FakeSource.open).toHaveLength(1);
	});

	it('takes it up when shown again, and asks for what it missed', async () => {
		const { Synced, LET_GO_AFTER } = await import('./synced.svelte.js');
		const s = new Synced<Doc>('/ui/prefs', 'person');
		await s.load();
		show(false);
		vi.advanceTimersByTime(LET_GO_AFTER);
		const before = gets;

		show(true);
		expect(FakeSource.open).toHaveLength(1);
		await vi.waitFor(() => expect(gets).toBe(before + 1));
		await vi.waitFor(() => expect(s.saved.version).toBe(gets));
	});

	it('does not open one in a tab that starts hidden, until it is shown', async () => {
		hidden = true;
		const { Synced } = await import('./synced.svelte.js');
		await new Synced<Doc>('/ui/prefs', 'person').load();
		expect(FakeSource.open).toHaveLength(0);
		show(true);
		expect(FakeSource.open).toHaveLength(1);
	});
});
