/**
 * `<hc-list-tools>`: the search, sort and chips over a list of devices, the
 * same on every plugin's device screen and on the app's own Devices tab.
 *
 *   <hc-list-tools placeholder="Find a device">
 *     <button class="hc-btn">Add a device</button>      (the list's actions, at the right)
 *   </hc-list-tools>
 *
 *   tools.chips = [{ id: 'doors', label: 'Doors' }, { id: 'low', label: 'Low battery', bad: true }];
 *   tools.sorts = [{ id: 'trouble', label: 'Trouble first' }, { id: 'name', label: 'Name' }];
 *   const { rows } = tools.view(all, { text, chips, sorts, name });   // see listView.ts
 *
 * It keeps what the person chose (`value`: `q`, `chip`, `sort`, `dir`), fires
 * `change` when that changes, and does the matching and ordering in `view`,
 * which also gives it each chip's count. The search and chip are kept in the
 * address (`q`, `show`, `sort`), so a link opens the same list, and the sort
 * is remembered on this browser. A `<th data-sort="battery">` in the same
 * screen sorts by that key when pressed.
 *
 * A plugin checks `customElements.get('hc-list-tools')`; in an app from
 * before it, it shows its whole list.
 */
import { mount, unmount, untrack } from 'svelte';
import { replaceState } from '$app/navigation';
import { page } from '$app/state';
import ListTools, { type Chip, type Sort } from './ListTools.svelte';
import {
	readSort,
	sortWord,
	viewOf,
	type ListSpec,
	type ListState,
	type ListView
} from './listView.js';

type Props = {
	state: ListState;
	placeholder?: string;
	chips: Chip[];
	sorts: Sort[];
	counts: Record<string, number>;
	none: boolean;
	onchange: (next: Partial<ListState>) => void;
};

const TAG = 'hc-list-tools';

/** The element, as a screen uses it. */
export interface ListToolsEl extends HTMLElement {
	value: ListState;
	chips: Chip[];
	sorts: Sort[];
	view<T>(rows: readonly T[], spec: ListSpec<T>): ListView<T>;
}

/** Make the toolbar available; safe to call more than once. */
export function defineListTools(): void {
	if (typeof customElements === 'undefined' || customElements.get(TAG)) return;

	class ListToolsElement extends HTMLElement {
		static observedAttributes = ['placeholder'];
		#props: Props = $state({
			state: { q: '', chip: 'all', sort: '', dir: 'asc' },
			chips: [],
			sorts: [],
			counts: {},
			none: false,
			onchange: (next: Partial<ListState>) => this.#chose(next)
		});
		#app: ReturnType<typeof mount> | undefined;
		#root: Node | undefined;
		/** Whether the person (or the address) chose the sort, so a plugin's list of sorts doesn't. */
		#sorted = false;

		get value(): ListState {
			return { ...this.#props.state };
		}
		set value(v: Partial<ListState>) {
			// As if chosen: the address follows, and `change` says so.
			this.#chose(v);
		}
		get chips(): Chip[] {
			return this.#props.chips;
		}
		set chips(v: Chip[]) {
			this.#props.chips = v ?? [];
		}
		get sorts(): Sort[] {
			return this.#props.sorts;
		}
		set sorts(v: Sort[]) {
			// Set from an effect in the app's own pages: nothing read here is that effect's to follow.
			untrack(() => {
				this.#props.sorts = v ?? [];
				const s = this.#props.state;
				// The first is the one a list starts in.
				const first = this.#props.sorts[0]?.id ?? '';
				if (!this.#sorted || !this.#props.sorts.some((o) => o.id === s.sort)) {
					if (s.sort !== first) s.sort = first;
					if (s.dir !== 'asc') s.dir = 'asc';
				}
				this.#mark();
			});
		}

		/** The rows that match, in order; and each chip's count, which the chips then show. */
		view<T>(rows: readonly T[], spec: ListSpec<T>): ListView<T> {
			const out = viewOf(rows, spec, this.#props.state);
			// Told after this pass: a plugin calls `view` while it draws.
			queueMicrotask(() => {
				const p = this.#props;
				const same =
					Object.keys(out.counts).length === Object.keys(p.counts).length &&
					Object.entries(out.counts).every(([k, n]) => p.counts[k] === n);
				if (!same) p.counts = out.counts;
				const none = out.rows.length === 0 && rows.length > 0;
				if (p.none !== none) p.none = none;
				// Its headings may have been drawn since.
				this.#mark();
			});
			return out;
		}

		attributeChangedCallback(_name: string, _old: string | null, now: string | null) {
			this.#props.placeholder = now ?? undefined;
		}

		connectedCallback() {
			if (this.#app) return;
			this.#read();
			const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
			this.#app = mount(ListTools, { target: root, props: this.#props });
			this.#root = this.getRootNode();
			this.#root.addEventListener('click', this.#heading);
			this.#root.addEventListener('keydown', this.#heading);
			this.#mark();
		}

		disconnectedCallback() {
			this.#root?.removeEventListener('click', this.#heading);
			this.#root?.removeEventListener('keydown', this.#heading);
			this.#root = undefined;
			if (!this.#app) return;
			const app = this.#app;
			this.#app = undefined;
			void unmount(app);
		}

		get #key(): string {
			return `hc.list:${location.pathname}:${this.getAttribute('name') ?? ''}`;
		}

		/** Start from the address, then what this browser remembers. */
		#read() {
			const q = new URL(location.href).searchParams;
			const s = this.#props.state;
			if (q.has('q')) s.q = q.get('q') ?? '';
			if (q.has('show')) s.chip = q.get('show') || 'all';
			let kept: string | null = null;
			try {
				kept = localStorage.getItem(this.#key);
			} catch {
				// No storage (private mode): the list starts in its own order.
			}
			const sort = readSort(q.get('sort')) ?? readSort(kept);
			if (sort) {
				Object.assign(s, sort);
				this.#sorted = true;
			}
		}

		#chose(next: Partial<ListState>) {
			untrack(() => this.#choose(next));
		}
		#choose(next: Partial<ListState>) {
			Object.assign(this.#props.state, next);
			const s = this.#props.state;
			if (next.sort !== undefined || next.dir !== undefined) {
				this.#sorted = true;
				try {
					localStorage.setItem(this.#key, sortWord(s));
				} catch {
					// Not remembered; it still sorts.
				}
			}
			const u = new URL(location.href);
			const put = (k: string, v: string) =>
				v ? u.searchParams.set(k, v) : u.searchParams.delete(k);
			put('q', s.q.trim());
			put('show', s.chip === 'all' ? '' : s.chip);
			put('sort', this.#sorted ? sortWord(s) : '');
			try {
				replaceState(u, page.state);
			} catch {
				// Before the app's router is ready: the address catches up on the next choice.
			}
			this.#mark();
			this.dispatchEvent(
				new CustomEvent('change', { detail: this.value, bubbles: true, composed: true })
			);
		}

		/** A heading that sorts was pressed. */
		#heading = (e: Event) => {
			if (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ') return;
			const th = (e.target as Element | null)?.closest?.('th[data-sort]');
			const id = th?.getAttribute('data-sort');
			if (!th || !id) return;
			if (e instanceof KeyboardEvent) e.preventDefault();
			const s = this.#props.state;
			this.#chose(
				s.sort === id ? { dir: s.dir === 'desc' ? 'asc' : 'desc' } : { sort: id, dir: 'asc' }
			);
		};

		/** Say on each sorting heading whether the list is in its order. */
		#mark() {
			const root = this.#root as ParentNode | undefined;
			if (!root?.querySelectorAll) return;
			queueMicrotask(() => {
				const s = this.#props.state;
				for (const th of root.querySelectorAll('th[data-sort]')) {
					const on = th.getAttribute('data-sort') === s.sort;
					th.setAttribute(
						'aria-sort',
						on ? (s.dir === 'desc' ? 'descending' : 'ascending') : 'none'
					);
					if (!th.hasAttribute('tabindex')) th.setAttribute('tabindex', '0');
				}
			});
		}
	}

	customElements.define(TAG, ListToolsElement);
}
