/**
 * Finding, narrowing and ordering a list of devices: what `<hc-list-tools>`
 * does for a plugin's device screen and the app's own Devices tab, so every
 * list answers the same way.
 */

/** What a list says about its rows. */
export interface ListSpec<T> {
	/** What search looks at: the name, room, kind, model and anything else worth finding it by. */
	text: (row: T) => (string | number | undefined | null)[];
	/** The rows `All` shows, when not every one (a bridge's dozens of scenes are left to their chip). */
	all?: (row: T) => boolean;
	/** A chip's rows, by the chip's id. `all` needs none. */
	chips?: Record<string, (row: T) => boolean>;
	/**
	 * A sort's key, by the sort's id: a number (smaller first) or words.
	 * Rows with no key go last, either way round.
	 */
	sorts?: Record<string, (row: T) => string | number | undefined | null>;
	/** The row's name: what equal rows are ordered by. */
	name?: (row: T) => string;
}

/** What the person chose. */
export interface ListState {
	q: string;
	chip: string;
	sort: string;
	dir: 'asc' | 'desc';
}

export interface ListView<T> {
	rows: T[];
	/** How many rows each chip has, `all` included, before the search. */
	counts: Record<string, number>;
}

/** A search's words, lower case. */
export const wordsOf = (q: string): string[] => q.trim().toLowerCase().split(/\s+/).filter(Boolean);

const collate = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function compare(a: unknown, b: unknown, flip: number): number {
	const noA = a === undefined || a === null || a === '';
	const noB = b === undefined || b === null || b === '';
	if (noA || noB) return Number(noA) - Number(noB);
	if (typeof a === 'number' && typeof b === 'number') return (a - b) * flip;
	return collate.compare(String(a), String(b)) * flip;
}

/** The rows that match, in order. */
export function viewOf<T>(all: readonly T[], spec: ListSpec<T>, state: ListState): ListView<T> {
	const inAll = spec.all;
	const counts: Record<string, number> = {
		all: inAll ? all.reduce((n, r) => n + Number(inAll(r)), 0) : all.length
	};
	for (const [id, test] of Object.entries(spec.chips ?? {}))
		counts[id] = all.reduce((n, r) => n + Number(test(r)), 0);

	const words = wordsOf(state.q);
	const chip = state.chip === 'all' ? undefined : spec.chips?.[state.chip];
	const rows = all.filter((r) => {
		if (chip ? !chip(r) : inAll && state.chip === 'all' && !inAll(r)) return false;
		if (!words.length) return true;
		const hay = spec
			.text(r)
			.filter((x) => x !== undefined && x !== null)
			.join(' ')
			.toLowerCase();
		return words.every((w) => hay.includes(w));
	});

	const key = spec.sorts?.[state.sort];
	const name = spec.name;
	if (key || name) {
		const flip = state.dir === 'desc' ? -1 : 1;
		const keyed = rows.map((r, i) => ({ r, i, k: key?.(r), n: name?.(r) ?? '' }));
		keyed.sort(
			(a, b) => (key ? compare(a.k, b.k, flip) : 0) || collate.compare(a.n, b.n) || a.i - b.i
		);
		return { rows: keyed.map((x) => x.r), counts };
	}
	return { rows, counts };
}

/** `name` or `name:desc`, as the address keeps a sort. */
export const sortWord = (s: Pick<ListState, 'sort' | 'dir'>): string =>
	s.dir === 'desc' ? `${s.sort}:desc` : s.sort;

export function readSort(
	word: string | null | undefined
): Pick<ListState, 'sort' | 'dir'> | undefined {
	if (!word) return undefined;
	const [sort, dir] = word.split(':');
	return sort ? { sort, dir: dir === 'desc' ? 'desc' : 'asc' } : undefined;
}
