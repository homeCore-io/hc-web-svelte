import { describe, expect, it } from 'vitest';
import { Opened, rowsWhere } from './opened.svelte.js';

const shown = (o: Opened, n: number) => [...Array(n).keys()].filter((i) => o.has(i));

describe('which rows of a rule list are open', () => {
	it('opens and closes a row only when told', () => {
		const o = new Opened([1]);
		expect(shown(o, 3)).toEqual([1]);
		o.set(0, true);
		o.set(1, false);
		expect(shown(o, 3)).toEqual([0]);
	});

	it('carries the others along when one is taken out', () => {
		const o = new Opened([0, 2, 3]);
		o.removed(1);
		expect(shown(o, 3)).toEqual([0, 1, 2]);
		o.removed(0);
		expect(shown(o, 2)).toEqual([0, 1]);
	});

	it('swaps with the row a moved one passes', () => {
		const o = new Opened([0]);
		o.moved(0, 1);
		expect(shown(o, 3)).toEqual([1]);
		o.moved(2, -1);
		expect(shown(o, 3)).toEqual([2]);
	});

	it('starts with the rows that want filling in', () => {
		expect(rowsWhere(['', 'a', ''], (x) => x === '')).toEqual([0, 2]);
	});
});
