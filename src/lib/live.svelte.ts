/**
 * The connection to homeCore's event stream (through the UI server, S3).
 *
 * Asks for the house as it stands on every connect (`snapshot=true`, H2), so
 * a reconnect after an outage resynchronises everything rather than leaving
 * whatever changed meanwhile stale. Frames go to whoever listens: rooms now,
 * devices in R2. The UI server adds the session's token to the upgrade, so
 * this URL carries none.
 */
import type { Frame } from './house.js';

export type LiveState = 'connecting' | 'live' | 'offline';

type Listener = (frame: Frame) => void;

class Live {
	state = $state<LiveState>('connecting');
	#socket: WebSocket | null = null;
	#retry = 0;
	#timer: ReturnType<typeof setTimeout> | null = null;
	#wanted = false;
	#listeners = new Set<Listener>();
	/** Whether the first frame was the house (H2), once known. */
	#snapshotted: boolean | null = null;
	#told = new Set<(had: boolean) => void>();
	/** Closed while the tab is hidden; opened again when it shows. */
	#parked = false;
	#parkTimer: ReturnType<typeof setTimeout> | null = null;
	#watching = false;
	#connections = 0;

	/** Counts connections made: a snapshot on a newer one may follow missed events. */
	get connection(): number {
		return this.#connections;
	}

	/**
	 * Whether homeCore sends the house on connect (H2). True as soon as the
	 * first snapshot arrives; false when the first frame is something else
	 * (a homeCore from before H2), the first connection fails, or nothing has
	 * come within `ms`. The lists load from the snapshot alone, so each is
	 * downloaded once, and over REST only when this says false.
	 */
	snapshotWithin(ms: number): Promise<boolean> {
		if (this.#snapshotted !== null) return Promise.resolve(this.#snapshotted);
		return new Promise((resolve) => {
			const done = (had: boolean) => {
				clearTimeout(timer);
				this.#told.delete(done);
				resolve(had);
			};
			const timer = setTimeout(() => done(false), ms);
			this.#told.add(done);
		});
	}

	#learned(had: boolean): void {
		if (this.#snapshotted !== null) return;
		this.#snapshotted = had;
		for (const tell of [...this.#told]) tell(had);
	}

	/** Hear every frame from now on. Returns the way to stop. */
	listen(listener: Listener): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	start(): void {
		this.#wanted = true;
		this.#parked = false;
		if (!this.#watching && typeof document !== 'undefined') {
			this.#watching = true;
			document.addEventListener('visibilitychange', () => this.#shown());
			// Left for another page, which the browser may keep whole to come
			// back to (its back/forward cache): a kept page lets go at once,
			// and connects again if it is come back to.
			if (typeof window !== 'undefined') {
				window.addEventListener('pagehide', () => this.#park(true));
				window.addEventListener('pageshow', (e) => {
					if ((e as PageTransitionEvent).persisted) this.#shown();
				});
			}
		}
		this.#open();
		this.#shown();
	}

	stop(): void {
		this.#wanted = false;
		this.#parked = false;
		if (this.#timer !== null) clearTimeout(this.#timer);
		if (this.#parkTimer !== null) clearTimeout(this.#parkTimer);
		this.#socket?.close();
		this.#socket = null;
	}

	/**
	 * A tab nobody has looked at for a while stops listening, so a dozen
	 * forgotten tabs don't each take every event the house sends. Shown
	 * again, it reconnects, and the snapshot brings it up to date at once.
	 */
	#shown(): void {
		if (this.#parkTimer !== null) clearTimeout(this.#parkTimer);
		this.#parkTimer = null;
		if (!this.#wanted) return;
		if (document.hidden) {
			this.#parkTimer = setTimeout(() => this.#park(), PARK_AFTER);
		} else if (this.#parked) {
			this.#parked = false;
			this.#retry = 0;
			this.#open();
		}
	}

	#park(left = false): void {
		if (!this.#wanted || (!left && !document.hidden)) return;
		if (this.#parkTimer !== null) clearTimeout(this.#parkTimer);
		this.#parkTimer = null;
		this.#parked = true;
		if (this.#timer !== null) clearTimeout(this.#timer);
		const socket = this.#socket;
		this.#socket = null;
		socket?.close();
		this.state = 'offline';
	}

	#open(): void {
		if (!this.#wanted || this.#parked) return;
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
		this.state = 'connecting';
		const url = new URL('/api/v1/events/stream', location.href);
		url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
		url.searchParams.set('snapshot', 'true');
		// Which tab this is, so homeCore's list of who's connected can tell
		// one person's tabs apart from a screen reconnecting over and over.
		url.searchParams.set('client_id', tabId());
		this.#connections++;
		const socket = new WebSocket(url);
		this.#socket = socket;
		socket.onopen = () => {
			this.#retry = 0;
			this.state = 'live';
		};
		socket.onmessage = (message) => {
			let frame: Frame;
			try {
				frame = JSON.parse(String(message.data)) as Frame;
			} catch {
				return;
			}
			this.#learned(frame.type === 'snapshot');
			for (const listener of this.#listeners) listener(frame);
		};
		socket.onclose = () => {
			if (this.#socket !== socket) return;
			this.state = 'offline';
			this.#learned(false);
			// Back off to 30 s, so a homeCore restart is picked up quickly and a
			// long outage doesn't hammer it. Each wait is cut by up to half at
			// random, so every screen in the house doesn't knock at once when
			// homeCore comes back.
			const wait = Math.min(30_000, 1000 * 2 ** this.#retry++) * (0.5 + Math.random() / 2);
			this.#timer = setTimeout(() => this.#open(), wait);
		};
	}
}

/** This tab's id: made once, kept while the tab lives. */
function tabId(): string {
	try {
		const had = sessionStorage.getItem('hc-tab');
		if (had) return had;
		const made = Math.random().toString(36).slice(2, 10);
		sessionStorage.setItem('hc-tab', made);
		return made;
	} catch {
		return 'tab';
	}
}

/**
 * How long the lists wait for the snapshot before loading over REST instead.
 * It normally arrives well inside a second; this only matters when homeCore
 * is slow to answer or too old to send one.
 */
export const SNAPSHOT_WAIT = 8000;

/** How long a hidden tab keeps listening before it lets go (see #shown). */
const PARK_AFTER = 5 * 60_000;

export const live = new Live();
