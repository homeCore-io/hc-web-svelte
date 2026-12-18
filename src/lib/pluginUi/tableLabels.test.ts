import { describe, expect, it } from 'vitest';
import { labelTables } from './tableLabels.js';

// Just enough of a table for labelTables: cells with text, spans and attributes.
const cell = (text: string, colSpan = 1) => {
	const attrs = new Map<string, string>();
	return {
		textContent: text,
		colSpan,
		getAttribute: (k: string) => attrs.get(k) ?? null,
		setAttribute: (k: string, v: string) => void attrs.set(k, v),
		attrs
	};
};
const table = (head: ReturnType<typeof cell>[], rows: ReturnType<typeof cell>[][]) => ({
	tHead: { rows: [{ cells: head }] },
	tBodies: [{ rows: rows.map((cells) => ({ cells })) }]
});

describe('a plugin table on a phone', () => {
	it('gives each cell its column’s heading, spans included', () => {
		const row = [cell('Office'), cell('-60'), cell('1 m'), cell('')];
		const wide = [cell('details', 4)];
		const t = table([cell('Name'), cell(' Signal ', 2), cell('')], [row, wide]);
		labelTables({ querySelectorAll: () => [t] } as unknown as ParentNode);
		expect(row.map((c) => c.getAttribute('data-label'))).toEqual(['Name', 'Signal', 'Signal', '']);
		expect(wide[0]!.getAttribute('data-label')).toBe('');
	});

	it('leaves a table without headings alone', () => {
		const c = cell('x');
		labelTables({
			querySelectorAll: () => [{ tHead: null, tBodies: [{ rows: [{ cells: [c] }] }] }]
		} as unknown as ParentNode);
		expect(c.getAttribute('data-label')).toBeNull();
	});
});
