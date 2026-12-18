import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { whileShown } from './refresh.js';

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
let doc: Doc;

beforeEach(() => {
	vi.useFakeTimers();
	doc = new Doc();
	vi.stubGlobal('document', doc);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('polling while the tab is shown', () => {
	it('reads every beat while shown, none while hidden', () => {
		const read = vi.fn();
		const stop = whileShown(read, 1000);
		vi.advanceTimersByTime(3000);
		expect(read).toHaveBeenCalledTimes(3);
		doc.show(false);
		vi.advanceTimersByTime(10_000);
		expect(read).toHaveBeenCalledTimes(3);
		stop();
	});

	it('shown again after a missed beat, reads at once', () => {
		const read = vi.fn();
		const stop = whileShown(read, 1000);
		doc.show(false);
		vi.advanceTimersByTime(1000);
		doc.show(true);
		expect(read).toHaveBeenCalledTimes(1);
		stop();
	});

	it('back before a beat was missed, waits for the next', () => {
		const read = vi.fn();
		const stop = whileShown(read, 1000);
		doc.show(false);
		vi.advanceTimersByTime(500);
		doc.show(true);
		expect(read).not.toHaveBeenCalled();
		stop();
	});

	it('stopped, reads no more', () => {
		const read = vi.fn();
		whileShown(read, 1000)();
		vi.advanceTimersByTime(5000);
		doc.show(false);
		doc.show(true);
		expect(read).not.toHaveBeenCalled();
	});
});
