import { describe, expect, it } from 'vitest';
import { sparkOf, sparkPoints } from './spark.js';

describe('sparkPoints', () => {
	it('orders rows by time and drops what is not a number', () => {
		const pts = sparkPoints([
			{ value: 21, recorded_at: '2026-12-27T10:00:00Z' },
			{ value: 'x', recorded_at: '2026-12-27T09:30:00Z' },
			{ value: 20, recorded_at: '2026-12-27T09:00:00Z' },
			{ value: 22, recorded_at: 'never' }
		]);
		expect(pts.map((p) => p.v)).toEqual([20, 21]);
	});
});

describe('sparkOf', () => {
	const pts = [
		{ t: 0, v: 10 },
		{ t: 50, v: 20 },
		{ t: 100, v: 15 }
	];
	it('fills its box: the high at the top, the low at the bottom', () => {
		const s = sparkOf(pts, 0, 100, 100, 24)!;
		expect(s.low).toBe(10);
		expect(s.high).toBe(20);
		expect(s.line).toBe('M0 22L50 2L100 12');
		expect(s.area.endsWith('L100 24L0 24Z')).toBe(true);
	});
	it('continues to the reading now', () => {
		const s = sparkOf(pts, 0, 200, 100, 24, 20)!;
		expect(s.line.endsWith('L100 2')).toBe(true);
	});
	it('draws a flat day through the middle', () => {
		const s = sparkOf([{ t: 0, v: 5 }], 0, 100, 100, 24, 5)!;
		expect(s.line).toBe('M0 12L100 12');
	});
	it('leaves out what is before the span, and draws nothing from one point', () => {
		expect(
			sparkOf(
				[
					{ t: -5, v: 1 },
					{ t: 10, v: 2 }
				],
				0,
				100,
				100,
				24
			)
		).toBeNull();
		expect(sparkOf([], 0, 100, 100, 24)).toBeNull();
	});
});
