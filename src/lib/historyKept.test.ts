import { describe, expect, it } from 'vitest';
import { canGoEarlier, keptMs, keptText, reachesPastKept } from './historyKept.js';

const DAY = 24 * 3600_000;

describe('history kept', () => {
	it('has no limit when everything is kept or core did not say', () => {
		expect(keptMs(0)).toBeNull();
		expect(keptMs(null)).toBeNull();
		expect(keptMs(undefined)).toBeNull();
		expect(keptText(0)).toBeNull();
		expect(reachesPastKept(0, 365 * DAY)).toBe(false);
		expect(canGoEarlier(null, 30 * DAY, 100)).toBe(true);
	});

	it('says how long, in words', () => {
		expect(keptMs(30)).toBe(30 * DAY);
		expect(keptText(30)).toBe('30 days');
		expect(keptText(1)).toBe('a day');
	});

	it('knows when a window starts before what is kept', () => {
		expect(reachesPastKept(30, 30 * DAY)).toBe(false);
		expect(reachesPastKept(7, 30 * DAY)).toBe(true);
		expect(reachesPastKept(30, 7 * DAY, 21 * DAY)).toBe(false);
		expect(reachesPastKept(30, 7 * DAY, 28 * DAY)).toBe(true);
	});

	it('stops stepping back once nothing earlier is kept', () => {
		// 30 days kept, a week at a time: weeks ending 7, 14, 21 and 28 days ago.
		expect(canGoEarlier(30, 7 * DAY, 0)).toBe(true);
		expect(canGoEarlier(30, 7 * DAY, 3)).toBe(true);
		expect(canGoEarlier(30, 7 * DAY, 4)).toBe(false);
		// A month at a time with a month kept: the month before is all gone.
		expect(canGoEarlier(30, 30 * DAY, 0)).toBe(false);
		expect(canGoEarlier(30, DAY, 28)).toBe(true);
		expect(canGoEarlier(30, DAY, 29)).toBe(false);
	});
});
