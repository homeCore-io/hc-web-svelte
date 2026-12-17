import { describe, expect, it } from 'vitest';
import {
	dateOf,
	dateShown,
	hourFrom,
	hoursOf,
	minutesOf,
	monthComesFirst,
	monthGrid,
	parseDate,
	parseTime,
	parts,
	stepTime,
	timeShown,
	weekStart,
	weekdayNames
} from './timepick.js';

describe('times', () => {
	it('shows a time on either clock', () => {
		expect(timeShown('18:05', '12h')).toBe('6:05 PM');
		expect(timeShown('00:30', '12h')).toBe('12:30 AM');
		expect(timeShown('12:00', '12h')).toBe('12:00 PM');
		expect(timeShown('06:00', '24h')).toBe('06:00');
		expect(timeShown('06:00:00', '24h')).toBe('06:00');
		expect(timeShown('', '24h')).toBe('');
		expect(timeShown('25:00', '24h')).toBe('');
	});

	it('reads what people type', () => {
		expect(parseTime('6')).toBe('06:00');
		expect(parseTime('630')).toBe('06:30');
		expect(parseTime('1830')).toBe('18:30');
		expect(parseTime('6:30')).toBe('06:30');
		expect(parseTime('6.30')).toBe('06:30');
		expect(parseTime('18h30')).toBe('18:30');
		expect(parseTime('6:30pm')).toBe('18:30');
		expect(parseTime('6:30 PM')).toBe('18:30');
		expect(parseTime('6p')).toBe('18:00');
		expect(parseTime('12am')).toBe('00:00');
		expect(parseTime('12 pm')).toBe('12:00');
		expect(parseTime('noon')).toBe('12:00');
		expect(parseTime('midnight')).toBe('00:00');
	});

	it('refuses what is not a time', () => {
		for (const s of ['', 'soon', '24:00', '6:60', '13pm', '0am', '123456']) {
			expect(parseTime(s), s).toBeUndefined();
		}
	});

	it('steps onto the step, then by it, across midnight', () => {
		expect(stepTime('06:07', 5)).toBe('06:10');
		expect(stepTime('06:07', -5)).toBe('06:05');
		expect(stepTime('06:10', 5)).toBe('06:15');
		expect(stepTime('23:55', 5)).toBe('00:00');
		expect(stepTime('00:00', -15)).toBe('23:45');
		expect(stepTime('', 1)).toBe('00:01');
	});

	it('lists hours and minutes for the picker', () => {
		expect(hoursOf('12h')).toEqual([12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
		expect(hoursOf('24h')).toHaveLength(24);
		expect(minutesOf(15)).toEqual([0, 15, 30, 45]);
		expect(minutesOf(15, 38)).toEqual([0, 15, 30, 38, 45]);
		expect(minutesOf(0)).toHaveLength(12);
	});

	it('turns a picked hour into the 24-hour one', () => {
		expect(hourFrom(12, false, '12h')).toBe(0);
		expect(hourFrom(12, true, '12h')).toBe(12);
		expect(hourFrom(6, true, '12h')).toBe(18);
		expect(hourFrom(18, false, '24h')).toBe(18);
	});

	it('takes seconds but keeps minutes', () => {
		expect(parts('07:15:30')).toEqual({ h: 7, m: 15 });
		expect(parts('7:5')).toBeUndefined();
	});
});

describe('dates', () => {
	const now = new Date(2026, 11, 17, 9, 0);

	it('knows a real date', () => {
		expect(dateOf('2026-02-28')?.getDate()).toBe(28);
		expect(dateOf('2026-02-30')).toBeUndefined();
		expect(dateOf('17/12/2026')).toBeUndefined();
	});

	it('shows a date in the language', () => {
		expect(dateShown('2026-12-17', 'en-US')).toBe('Thu, Dec 17, 2026');
		expect(dateShown('', 'en-US')).toBe('');
	});

	it('reads dates written the language’s way', () => {
		expect(parseDate('today', now)).toBe('2026-12-17');
		expect(parseDate('Tomorrow', now)).toBe('2026-12-18');
		expect(parseDate('yesterday', now)).toBe('2026-12-16');
		expect(parseDate('2027-01-02', now)).toBe('2027-01-02');
		expect(parseDate('12/25', now, 'en-US')).toBe('2026-12-25');
		expect(parseDate('25/12/27', now, 'en-GB')).toBe('2027-12-25');
		expect(parseDate('31/02/2027', now, 'en-GB')).toBeUndefined();
		expect(parseDate('soon', now)).toBeUndefined();
		expect(monthComesFirst('en-US')).toBe(true);
		expect(monthComesFirst('de-DE')).toBe(false);
	});

	it('starts the week where the language does', () => {
		expect(weekStart('en-US')).toBe(0);
		expect(weekStart('en-GB')).toBe(1);
		expect(weekdayNames(1, 'en-GB')[0]).toBe('Mo');
		expect(weekdayNames(0, 'en-US')[0]).toBe('Su');
	});

	it('lays out six weeks round the month', () => {
		const grid = monthGrid(2026, 11, 1);
		expect(grid).toHaveLength(42);
		// 1 Dec 2026 is a Tuesday: a Monday-first grid starts on 30 Nov.
		expect(grid[0]).toEqual({ value: '2026-11-30', day: 30, inMonth: false });
		expect(grid[1]).toEqual({ value: '2026-12-01', day: 1, inMonth: true });
		expect(monthGrid(2026, 11, 0)[2]?.value).toBe('2026-12-01');
	});
});
