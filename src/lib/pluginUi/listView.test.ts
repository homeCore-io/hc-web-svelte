import { describe, expect, it } from 'vitest';
import { readSort, sortWord, viewOf, type ListSpec, type ListState } from './listView.js';

interface Row {
	name: string;
	room?: string;
	battery?: number;
	off?: boolean;
}
const rows: Row[] = [
	{ name: 'Porch 10', room: 'Porch', battery: 80 },
	{ name: 'Porch 2', room: 'Porch', off: true },
	{ name: 'Attic', room: 'Attic', battery: 9 },
	{ name: 'Hall', battery: 55 }
];
const spec: ListSpec<Row> = {
	text: (r) => [r.name, r.room],
	chips: { off: (r) => !!r.off, low: (r) => (r.battery ?? 100) < 20 },
	sorts: {
		trouble: (r) => (r.off ? 0 : (r.battery ?? 100) < 20 ? 1 : 2),
		name: (r) => r.name,
		room: (r) => r.room,
		battery: (r) => r.battery
	},
	name: (r) => r.name
};
const st = (s: Partial<ListState> = {}): ListState => ({
	q: '',
	chip: 'all',
	sort: 'name',
	dir: 'asc',
	...s
});
const names = (s: Partial<ListState>) => viewOf(rows, spec, st(s)).rows.map((r) => r.name);

describe('viewOf', () => {
	it('orders names as people read them', () => {
		expect(names({})).toEqual(['Attic', 'Hall', 'Porch 2', 'Porch 10']);
	});
	it('puts trouble first, then by name', () => {
		expect(names({ sort: 'trouble' })).toEqual(['Porch 2', 'Attic', 'Hall', 'Porch 10']);
	});
	it('keeps rows without a key last, either way round', () => {
		expect(names({ sort: 'battery' })).toEqual(['Attic', 'Hall', 'Porch 10', 'Porch 2']);
		expect(names({ sort: 'battery', dir: 'desc' })).toEqual([
			'Porch 10',
			'Hall',
			'Attic',
			'Porch 2'
		]);
		expect(names({ sort: 'room' }).at(-1)).toBe('Hall');
	});
	it('needs every word, in any field', () => {
		expect(names({ q: ' porch 10 ' })).toEqual(['Porch 10']);
		expect(names({ q: 'ATTIC' })).toEqual(['Attic']);
		expect(names({ q: 'porch cellar' })).toEqual([]);
	});
	it('narrows by a chip, with the search', () => {
		expect(names({ chip: 'low' })).toEqual(['Attic']);
		expect(names({ chip: 'off', q: 'attic' })).toEqual([]);
	});
	it('counts each chip over every row', () => {
		expect(viewOf(rows, spec, st({ q: 'nothing', chip: 'low' })).counts).toEqual({
			all: 4,
			off: 1,
			low: 1
		});
	});
	it('leaves out of All what the list says to', () => {
		const v = viewOf(rows, { ...spec, all: (r) => !r.off }, st());
		expect(v.rows.map((r) => r.name)).toEqual(['Attic', 'Hall', 'Porch 10']);
		expect(v.counts.all).toBe(3);
		expect(viewOf(rows, { ...spec, all: (r) => !r.off }, st({ chip: 'off' })).rows).toHaveLength(1);
	});
	it('shows everything for a chip or sort it does not know', () => {
		expect(names({ chip: 'gone', sort: 'gone' })).toEqual(['Attic', 'Hall', 'Porch 2', 'Porch 10']);
	});
});

describe('the sort in the address', () => {
	it('reads back what it wrote', () => {
		expect(sortWord({ sort: 'name', dir: 'asc' })).toBe('name');
		expect(readSort(sortWord({ sort: 'battery', dir: 'desc' }))).toEqual({
			sort: 'battery',
			dir: 'desc'
		});
		expect(readSort('')).toBeUndefined();
		expect(readSort(null)).toBeUndefined();
	});
});
