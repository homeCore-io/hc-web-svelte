import { describe, expect, it } from 'vitest';
import type { PluginRecord } from './plugins.js';
import { alertPips, backupMeter, diskParts, pluginPips, shareOf } from './statDraw.js';

const plugin = (id: string, enabled: boolean, status: string, notices: unknown[] = []) =>
	({ plugin_id: id, enabled, status, notices }) as unknown as PluginRecord;

describe('pluginPips', () => {
	it('draws trouble first and says what each is', () => {
		const d = pluginPips(
			[
				plugin('plugin.a', true, 'active'),
				plugin('plugin.b', true, 'stopped'),
				plugin('plugin.c', false, 'stopped'),
				plugin('plugin.d', true, 'active', [{ level: 'warning', message: 'x' }])
			],
			(p) => p.plugin_id
		);
		expect(d.kind === 'pips' && d.pips.map((p) => p.tone)).toEqual(['bad', 'warn', 'good', 'off']);
		expect(d.kind === 'pips' && d.pips[0]!.title).toBe('plugin.b: not running');
	});
});

describe('alertPips', () => {
	it('puts the worst first', () => {
		const d = alertPips([
			{ id: '1', severity: 'info', message: 'i' },
			{ id: '2', severity: 'critical', message: 'c' },
			{ id: '3', severity: 'warning', message: 'w' }
		]);
		expect(d.kind === 'pips' && d.pips.map((p) => p.tone)).toEqual(['bad', 'warn', 'info']);
	});
});

describe('backupMeter', () => {
	const now = Date.parse('2026-12-27T12:00:00Z');
	it('is full when just made and runs down to the due day', () => {
		expect(backupMeter('2026-12-27T12:00:00Z', 30, now)).toEqual({
			kind: 'meter',
			share: 1,
			bad: false
		});
		const half = backupMeter('2026-12-12T12:00:00Z', 30, now);
		expect(half.kind === 'meter' && half.share).toBeCloseTo(0.5);
	});
	it('is empty and bad when overdue or never made', () => {
		expect(backupMeter('2026-10-01T12:00:00Z', 30, now)).toEqual({
			kind: 'meter',
			share: 0,
			bad: true
		});
		expect(backupMeter(null, 30, now)).toEqual({ kind: 'meter', share: 0, bad: true });
	});
});

describe('diskParts', () => {
	it('splits the disk into what homeCore reports, the rest and what is free', () => {
		const parts = diskParts({
			disk: { total_bytes: 1000, free_bytes: 400 },
			history_db_bytes: 300,
			state_db_bytes: 50,
			backups_bytes: 100
		})!;
		expect(parts.map((p) => [p.tone, p.share])).toEqual([
			['history', 0.3],
			['state', 0.05],
			['backups', 0.1],
			['other', 0.15],
			['free', 0.4]
		]);
	});
	it('is undefined without a disk, and never counts more than is used', () => {
		expect(diskParts({ history_db_bytes: 1, state_db_bytes: 1 })).toBeUndefined();
		const parts = diskParts({
			disk: { total_bytes: 100, free_bytes: 90 },
			history_db_bytes: 500,
			state_db_bytes: 5
		})!;
		expect(parts.reduce((n, p) => n + p.share, 0)).toBeCloseTo(1);
	});
});

describe('shareOf', () => {
	it('stays between 0 and 1', () => {
		expect(shareOf(5, 0)).toBe(0);
		expect(shareOf(5, 2)).toBe(1);
		expect(shareOf(1, 4)).toBe(0.25);
	});
});
