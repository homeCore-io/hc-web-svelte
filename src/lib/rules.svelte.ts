/**
 * The house's rules, kept current for the pages that only name them — a
 * device's "used by", a helper's or a mode's rules, a channel's senders,
 * search. homeCore says when one changes (`rule_changed`, `rule_removed`);
 * a reconnect reads them again, for anything said while the stream was
 * down or the tab had let it go (live.svelte.ts), and so does a snapshot
 * sent because this tab fell behind (`missed`). A tab only switched away
 * from missed nothing, so coming back alone doesn't read them.
 */
import { loadRules, type RuleRef } from './uses.js';
import { live } from './live.svelte.js';

class LiveRules {
	list = $state.raw<RuleRef[]>([]);
	#started = false;
	/** The connection the list was last read during (live.connection). */
	#readOn = -1;

	/** Read them, and keep them current from then on. Safe to call often. */
	start(): void {
		if (this.#started) return;
		this.#started = true;
		void this.load();
		live.listen((frame) => {
			const f = frame as { type: string; rule?: RuleRef; rule_id?: string; missed?: number };
			// A snapshot on the connection the list was read during adds nothing,
			// unless it came because events were missed.
			if (f.type === 'snapshot' && (live.connection !== this.#readOn || f.missed !== undefined))
				void this.load();
			else if (f.type === 'rule_changed' && f.rule) {
				const r = f.rule;
				this.list = this.list.some((x) => x.id === r.id)
					? this.list.map((x) => (x.id === r.id ? r : x))
					: [...this.list, r];
			} else if (f.type === 'rule_removed' && f.rule_id) {
				this.list = this.list.filter((x) => x.id !== f.rule_id);
			}
		});
	}

	async load(): Promise<void> {
		this.#readOn = live.connection;
		const got = await loadRules();
		if (got) this.list = got;
	}
}

export const liveRules = new LiveRules();
