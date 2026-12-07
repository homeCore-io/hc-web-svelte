/**
 * How many days of device history homeCore keeps, read once from
 * `/system/status` the first time something asks. null until it answers, and
 * for a core too old to say; 0 when everything is kept. See `historyKept.ts`.
 */
class HistoryKept {
	#days = $state<number | null>(null);
	#asked = false;

	get days(): number | null {
		if (!this.#asked) {
			this.#asked = true;
			void this.#load();
		}
		return this.#days;
	}

	/** After the setting changes, so the next read asks again. */
	forget(): void {
		this.#asked = false;
	}

	async #load(): Promise<void> {
		try {
			const res = await fetch('/api/v1/system/status');
			if (!res.ok) return;
			const s = (await res.json()) as { history_retention_days?: unknown };
			if (typeof s.history_retention_days === 'number') this.#days = s.history_retention_days;
		} catch {
			// Not known: charts say nothing about it.
		}
	}
}

export const historyKept = new HistoryKept();
