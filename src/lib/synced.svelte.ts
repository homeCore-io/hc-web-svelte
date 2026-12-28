/**
 * A document on the UI server, kept in step here (S2, M1): a person's own
 * preferences, or the household's shared edits and settings.
 *
 * Changes show at once and are saved behind. Each save says which version it
 * was made against; if another screen saved first, the server hands back what
 * it has, and the same change is made again on top of that — so two people's
 * changes, or one person's on two screens, both survive. Other screens hear
 * of the save on the UI server's change stream and reload.
 *
 * A change that couldn't be saved stays shown, and goes again with the next
 * save, so a blip loses nothing and the screen never quietly drops a change.
 */

export type Edit<D> = (doc: D) => D;

export class Synced<D extends { version: number }> {
	doc = $state<D>() as D;
	loaded = $state(false);
	/** Set when a save has failed for good; the change is still shown here. */
	trouble = $state<string | null>(null);
	/**
	 * Set while the server hasn't handed the document over: what is shown is
	 * generated, not what was saved, and loading tries again until it is.
	 */
	missing = $state(false);

	#url: string;
	#kind: string;
	#migrate: Edit<D>;
	#queue: Promise<void> = Promise.resolve();
	#listeners = new Set<(doc: D) => void>();
	/** What the server last confirmed. */
	#saved: D;
	/** Changes made here and not yet saved, oldest first, including any that failed. */
	#pending: Edit<D>[] = [];

	/** `migrate` reads an older shape of the document in today's (04 §7). */
	constructor(url: string, kind: string, migrate: Edit<D> = (d) => d) {
		this.#url = url;
		this.#kind = kind;
		this.#migrate = migrate;
		this.#saved = { version: 0 } as D;
		this.doc = this.#saved;
	}

	/** What the server last confirmed, without changes still being saved. */
	get saved(): D {
		return this.#saved;
	}

	async load(): Promise<void> {
		await this.#fetch();
		this.loaded = true;
		follow(this.#kind, (version) => {
			if (version > this.#saved.version) void this.#reload();
		});
	}

	#wait = 0;
	#retry: ReturnType<typeof setTimeout> | undefined;
	/**
	 * Asks for the document; failing, says so and asks again a little later each time.
	 * Only one ask waits at a time, and a refusal (a 4xx other than a timeout or too
	 * many asks) isn't asked again: it won't change until the sign-in does.
	 */
	async #fetch(): Promise<void> {
		clearTimeout(this.#retry);
		this.#retry = undefined;
		let status = 0;
		try {
			const res = await fetch(this.#url);
			if (res.ok) {
				this.#take((await res.json()) as D);
				this.missing = false;
				this.#wait = 0;
				return;
			}
			status = res.status;
		} catch {
			// Shown as generated until the server answers.
		}
		this.missing = true;
		if (status >= 400 && status < 500 && status !== 408 && status !== 429) return;
		this.#wait = Math.min(30_000, this.#wait === 0 ? 2_000 : this.#wait * 2);
		clearTimeout(this.#retry);
		this.#retry = setTimeout(() => void this.#fetch(), this.#wait);
	}

	/** Hear the document whenever it is loaded afresh. */
	onLoad(listener: (doc: D) => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	/** Make a change: shown now, saved behind. */
	change(edit: Edit<D>): Promise<void> {
		this.#pending.push(edit);
		this.#show();
		this.#queue = this.#queue.then(async () => {
			// Everything still unsaved goes together; a failed change is kept for the next try.
			const edits = [...this.#pending];
			if (edits.length === 0) return;
			const all: Edit<D> = (d) => edits.reduce((x, e) => e(x), d);
			// Refused (no right to change it) can never succeed, so it isn't kept.
			if ((await this.#save(all)) !== 'failed') this.#pending.splice(0, edits.length);
			this.#show();
		});
		return this.#queue;
	}

	#show(): void {
		this.doc = {
			...this.#pending.reduce((d, e) => e(d), this.#saved),
			version: this.#saved.version
		};
	}

	async #save(edit: Edit<D>, tries = 0): Promise<'saved' | 'failed' | 'refused'> {
		// Saved against the server's last word, not against our optimistic copy.
		const base = this.#saved;
		const next = { ...edit(base), version: base.version };
		let res: Response;
		try {
			res = await fetch(this.#url, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(next)
			});
		} catch {
			this.trouble = "Couldn't save. This change is only on this screen for now.";
			return 'failed';
		}
		if (res.status === 409 && tries < 3) {
			const body = (await res.json().catch(() => ({}))) as { current?: D };
			this.#saved = this.#migrate(body.current ?? ({ version: 0 } as D));
			return this.#save(edit, tries + 1);
		}
		if (res.status === 403) {
			this.trouble = "You can't change this. Ask an admin.";
			return 'refused';
		}
		if (!res.ok) {
			this.trouble = "Couldn't save. This change is only on this screen for now.";
			return 'failed';
		}
		this.trouble = null;
		this.#saved = (await res.json()) as D;
		return 'saved';
	}

	#take(doc: D): void {
		this.#saved = this.#migrate(doc);
		this.#show();
		for (const l of this.#listeners) l(this.#saved);
	}

	async #reload(): Promise<void> {
		try {
			const res = await fetch(this.#url);
			if (!res.ok) return;
			const doc = (await res.json()) as D;
			if (doc.version > this.#saved.version) this.#take(doc);
			this.missing = false;
		} catch {
			// The next change event tries again.
		}
	}
}

// ---- the UI server's change stream, one per screen ----

let events: EventSource | null = null;
const followers = new Map<string, (version: number) => void>();

/**
 * How long a hidden tab keeps the stream before it lets go. Short, because
 * the stream is an HTTP request that never ends, and a browser allows six of
 * those to one address over plain http, shared by every tab: six forgotten
 * tabs of the house left none for the seventh, whose pages then never loaded.
 */
export const LET_GO_AFTER = 30_000;
let letGo: ReturnType<typeof setTimeout> | null = null;
let watching = false;

function listen(): void {
	if (events !== null || typeof EventSource === 'undefined') return;
	events = new EventSource('/ui/events');
	events.addEventListener('change', (e) => {
		const change = JSON.parse((e as MessageEvent<string>).data) as {
			kind: string;
			version: number;
		};
		followers.get(change.kind)?.(change.version);
	});
}

/** Hidden: let the stream go after a while. Shown: take it up, and ask for what was missed. */
function shown(): void {
	if (letGo !== null) clearTimeout(letGo);
	letGo = null;
	if (document.hidden) {
		letGo = setTimeout(() => {
			letGo = null;
			if (!document.hidden) return;
			events?.close();
			events = null;
		}, LET_GO_AFTER);
	} else if (events === null && followers.size > 0) {
		listen();
		// Nothing says what changed meanwhile: every document asks again, and
		// takes the answer only if it is newer than what it has.
		for (const heard of followers.values()) heard(Infinity);
	}
}

/**
 * Leaving for another page: let the stream go at once. A browser may keep the
 * page it left whole, to come back to in an instant (its back/forward cache),
 * and a page kept that way keeps its stream: five pages left behind by full
 * loads and the sixth had no connection for anything, so its screens sat
 * unloaded for half a minute.
 */
function left(): void {
	if (letGo !== null) clearTimeout(letGo);
	letGo = null;
	events?.close();
	events = null;
}

/** Come back to from that cache: take the stream up again, as a shown tab does. */
function back(e: Event): void {
	if ((e as PageTransitionEvent).persisted) shown();
}

function follow(kind: string, heard: (version: number) => void): void {
	followers.set(kind, heard);
	if (typeof document !== 'undefined' && !watching) {
		watching = true;
		document.addEventListener('visibilitychange', shown);
		if (typeof window !== 'undefined') {
			window.addEventListener('pagehide', left);
			window.addEventListener('pageshow', back);
		}
	}
	// A tab opened in the background waits until it is looked at.
	if (typeof document !== 'undefined' && document.hidden && events === null) return;
	listen();
}
