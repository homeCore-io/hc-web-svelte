import { describe, expect, it } from 'vitest';
import { backupWeek, diskShares, lowDisk } from './backupWeek.js';

const at = (day: number, hour = 9) => new Date(2026, 11, day, hour, 45).getTime();
const b = (day: number) => ({
	name: `b${day}`,
	bytes: 50_000_000,
	created_at: new Date(at(day)).toISOString()
});

describe('the week of backups', () => {
	it('a backup every day: none missed, today last', () => {
		const week = backupWeek([18, 19, 20, 21, 22, 23, 24].map(b), 24, at(24, 20));
		expect(week).toHaveLength(7);
		expect(week.every((d) => d.backup && !d.missed)).toBe(true);
		expect(week[6]!.today).toBe(true);
		expect(week[6]!.backup!.name).toBe('b24');
	});

	it('a day between two kept backups with none is missed', () => {
		const week = backupWeek([20, 21, 23, 24].map(b), 24, at(24, 20));
		const missed = week.filter((d) => d.missed);
		expect(missed).toHaveLength(1);
		expect(new Date(missed[0]!.at).getDate()).toBe(22);
	});

	it('days before the oldest kept backup are not missed', () => {
		const week = backupWeek([22, 23, 24].map(b), 24, at(24, 20));
		expect(week.slice(0, 4).every((d) => !d.backup && !d.missed)).toBe(true);
	});

	it('today is not missed until the backup is hours overdue', () => {
		expect(backupWeek([22, 23].map(b), 24, at(24, 10))[6]!.missed).toBe(false);
		expect(backupWeek([22, 23].map(b), 24, at(24, 14))[6]!.missed).toBe(true);
	});

	it('days after the newest are missed once one was due', () => {
		const week = backupWeek([20, 21].map(b), 24, at(24, 20));
		expect(week.slice(4).every((d) => d.missed)).toBe(true);
	});

	it('a weekly schedule, or none, misses no day', () => {
		expect(backupWeek([20].map(b), 168, at(24, 20)).some((d) => d.missed)).toBe(false);
		expect(backupWeek([20].map(b), 0, at(24, 20)).some((d) => d.missed)).toBe(false);
		expect(backupWeek([], 24, at(24, 20)).some((d) => d.missed)).toBe(false);
	});
});

describe('the disk', () => {
	it('is low under a tenth free, or without room for three backups', () => {
		expect(lowDisk({ total_bytes: 100, free_bytes: 9 }, 1)).toMatch(/tenth/);
		expect(lowDisk({ total_bytes: 1000, free_bytes: 200 }, 100)).toMatch(/three/);
		expect(lowDisk({ total_bytes: 1000, free_bytes: 500 }, 100)).toBeNull();
	});

	it('shares add up to the whole', () => {
		const s = diskShares({ total_bytes: 1000, free_bytes: 600 }, 100, 50);
		expect(s).toEqual({ history: 10, backups: 5, other: 25, free: 60, otherBytes: 250 });
		const odd = diskShares({ total_bytes: 1000, free_bytes: 950 }, 100, 50);
		expect(odd.history + odd.backups + odd.other + odd.free).toBeCloseTo(100);
	});
});
