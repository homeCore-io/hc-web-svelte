/**
 * Sending commands to devices, and the waiting state while the house catches
 * up (C8). See `pending.ts` for what counts as confirmed.
 */
import { confirmed, patienceFor, type Pending } from './pending.js';
import { shortWarning } from './diagnostics.js';

/** How long a "didn't respond" note stays on a card. */
const NOTE_MS = 4_000;
/** How long homeCore's warning on a command stays (it's longer to read). */
const WARNING_MS = 10_000;

class Commands {
	pending = $state<Record<string, Pending>>({});
	/** A short message on a card: "Didn't respond", "Couldn't send", "Not sent, try again". */
	notes = $state<Record<string, string>>({});
	/** homeCore's warning on a command it sent anyway: its plugin isn't well. */
	warnings = $state<Record<string, string>>({});

	/**
	 * Set attributes: `{ on: true }`, `{ brightness_pct: 40 }`. Asking for what
	 * the device already reports changes nothing, so homeCore sends no event to
	 * confirm it — that is sent without waiting.
	 */
	async set(
		id: string,
		kind: string,
		want: Record<string, unknown>,
		current: Record<string, unknown>
	): Promise<void> {
		if (confirmed(want, current)) {
			await this.#send(id, want);
			return;
		}
		const until = Date.now() + patienceFor(kind);
		this.pending = { ...this.pending, [id]: { want, until } };
		this.#clearNote(id);
		setTimeout(() => this.#expire(id, until), until - Date.now() + 50);
		if (!(await this.#send(id, want))) this.#drop(id);
	}

	/**
	 * Wait for a device to report `want`, for a command something else sent on
	 * its behalf (a room's Room off): shown as waiting until it does.
	 */
	expect(
		id: string,
		kind: string,
		want: Record<string, unknown>,
		current: Record<string, unknown>
	) {
		if (confirmed(want, current)) return;
		const until = Date.now() + patienceFor(kind);
		this.pending = { ...this.pending, [id]: { want, until } };
		this.#clearNote(id);
		setTimeout(() => this.#expire(id, until), until - Date.now() + 50);
	}

	/** Run one of the device's declared actions — nothing to wait for. */
	async act(id: string, action: string, params: Record<string, unknown> = {}): Promise<boolean> {
		this.#clearNote(id);
		return this.#send(id, { action, ...params });
	}

	/**
	 * Run an action that stands for a reading (a Sonos's `set_volume`), shown
	 * as waiting, as `set` is, until the device reports `want`.
	 */
	async actFor(
		id: string,
		kind: string,
		action: string,
		params: Record<string, unknown>,
		want: Record<string, unknown>,
		current: Record<string, unknown>
	): Promise<boolean> {
		this.expect(id, kind, want, current);
		this.#clearNote(id);
		const sent = await this.#send(id, { action, ...params });
		if (!sent) this.#drop(id);
		return sent;
	}

	/** A command in the device's own words, sent as it is (a WLED look). */
	async send(id: string, body: Record<string, unknown>): Promise<boolean> {
		this.#clearNote(id);
		return this.#send(id, body);
	}

	/** A homeCore timer's own commands: start, cancel. */
	async timer(id: string, body: Record<string, unknown>): Promise<boolean> {
		this.#clearNote(id);
		return this.#send(id, body);
	}

	/** Called on every state report: a command whose values have arrived is done. */
	settle(id: string, attrs: Record<string, unknown>): void {
		const p = this.pending[id];
		if (p !== undefined && confirmed(p.want, attrs)) this.#drop(id);
	}

	async #send(id: string, body: Record<string, unknown>): Promise<boolean> {
		try {
			const res = await fetch(`/api/v1/devices/${encodeURIComponent(id)}/state`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			});
			if (res.ok) {
				// Sent, but its plugin isn't well (core 0.1.133): said at once.
				const said = (await res.json().catch(() => null)) as { warning?: unknown } | null;
				if (typeof said?.warning === 'string') this.#warn(id, said.warning);
				else this.#clearWarning(id);
				return true;
			}
			// 503: homeCore has lost its broker for the moment (core 0.3.3); the
			// command was dropped, not queued, so trying again is safe.
			this.#note(
				id,
				res.status === 403
					? 'Not allowed'
					: res.status === 503
						? 'Not sent, try again'
						: "Couldn't send"
			);
		} catch {
			this.#note(id, "Couldn't reach homeCore");
		}
		return false;
	}

	/** A card's few words, and the whole sentence for the device's own page. */
	#warn(id: string, text: string): void {
		this.warnings = { ...this.warnings, [id]: text };
		this.#note(id, shortWarning(text), WARNING_MS);
		setTimeout(() => {
			if (this.warnings[id] === text) this.#clearWarning(id);
		}, WARNING_MS);
	}

	#clearWarning(id: string): void {
		if (!(id in this.warnings)) return;
		const rest = { ...this.warnings };
		delete rest[id];
		this.warnings = rest;
	}

	#expire(id: string, until: number): void {
		const p = this.pending[id];
		// A later press replaced this one; it has its own timer.
		if (p === undefined || p.until !== until) return;
		this.#drop(id);
		this.#note(id, "Didn't respond");
	}

	#drop(id: string): void {
		if (!(id in this.pending)) return;
		const rest = { ...this.pending };
		delete rest[id];
		this.pending = rest;
	}

	#note(id: string, text: string, ms = NOTE_MS): void {
		this.notes = { ...this.notes, [id]: text };
		setTimeout(() => {
			if (this.notes[id] === text) this.#clearNote(id);
		}, ms);
	}

	#clearNote(id: string): void {
		if (!(id in this.notes)) return;
		const rest = { ...this.notes };
		delete rest[id];
		this.notes = rest;
	}
}

export const commands = new Commands();
