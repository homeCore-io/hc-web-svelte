/**
 * The house's alerts, live (N7): from the stream's snapshot and kept current
 * from its events, as rooms are; over REST only when no snapshot comes.
 */
import { alertsAfter, byDevice, sortAlerts, type Alert } from './alerts.js';
import { live, SNAPSHOT_WAIT } from './live.svelte.js';
import { judgeBatteriesBy } from './card.js';

class Alerts {
	// Raw: every change makes a new list (alertsAfter), never edits this one.
	list = $state.raw<Alert[]>([]);
	/** Whether this homeCore has alerts at all (H4); an older one answers 404. */
	known = $state(false);
	/** Those that count: a kind the house set to quiet is listed, never counted or put on Home. */
	loud = $derived(this.list.filter((a) => !a.quiet));
	byDevice = $derived(byDevice(this.list));
	/** The devices homeCore says have a low battery: one lookup per card, not a scan. */
	lowBattery: ReadonlySet<string> = $derived(
		new Set(this.list.filter((a) => a.kind === 'low_battery').map((a) => a.device_id))
	);
	#unfollow: (() => void) | null = null;
	#streamed = false;

	async load(): Promise<void> {
		this.#unfollow ??= live.listen((frame) => {
			const next = alertsAfter(this.list, frame);
			if (next === undefined) return;
			if (frame.type === 'snapshot') this.#streamed = true;
			this.known = true;
			this.list = next;
		});
		if (await live.snapshotWithin(SNAPSHOT_WAIT)) return;
		try {
			const res = await fetch('/api/v1/alerts');
			if (!res.ok || this.#streamed) return;
			this.list = sortAlerts((await res.json()) as Alert[]);
			this.known = true;
		} catch {
			// The stream's snapshot fills it in.
		}
	}
}

export const alerts = new Alerts();

// A card's low battery is homeCore's: its threshold, its recovery band and
// what's been ignored. Reading `list` here makes every card that asks follow it.
judgeBatteriesBy(
	(id) => (alerts.known ? alerts.lowBattery.has(id) : undefined),
	() => (alerts.known ? alerts.lowBattery : null)
);
