/**
 * Which rows of one list in the rule editor are open (a trigger, a check, a
 * step). Kept by the list, not worked out from what each row says: a row
 * opens when it's added or pressed and stays open while it's being filled
 * in, until someone closes it. Taking a row out or moving one carries the
 * others' state with them.
 */
export class Opened {
	#open = $state.raw<ReadonlySet<number>>(new Set());

	/** `initial`: the rows open to begin with. */
	constructor(initial: Iterable<number> = []) {
		this.#open = new Set(initial);
	}

	has(i: number): boolean {
		return this.#open.has(i);
	}

	set(i: number, on: boolean): void {
		if (this.#open.has(i) === on) return;
		const next = new Set(this.#open);
		if (on) next.add(i);
		else next.delete(i);
		this.#open = next;
	}

	/** Start again: these rows open, the rest closed. */
	reset(open: Iterable<number> = []): void {
		this.#open = new Set(open);
	}

	/** Row `i` was taken out: the rows after it move up one. */
	removed(i: number): void {
		this.#open = new Set([...this.#open].filter((j) => j !== i).map((j) => (j > i ? j - 1 : j)));
	}

	/** Row `i` moved `by` places (±1): it and the row it passed swap. */
	moved(i: number, by: number): void {
		const j = i + by;
		const a = this.#open.has(i);
		const b = this.#open.has(j);
		const next = new Set(this.#open);
		next.delete(i);
		next.delete(j);
		if (a) next.add(j);
		if (b) next.add(i);
		this.#open = next;
	}
}

/** The rows of `list` for which `wanted` holds: those to open at first. */
export function rowsWhere<T>(list: readonly T[], wanted: (x: T) => boolean): number[] {
	return list.flatMap((x, i) => (wanted(x) ? [i] : []));
}
