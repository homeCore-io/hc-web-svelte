/**
 * Read a page again when someone comes back to it — another tab, the phone
 * woken — for the settings homeCore doesn't announce changes to (people,
 * keys, displays, alert rules, the settings file…). Returns the way to stop,
 * for `onMount` to hand back.
 */
export function onReturn(reload: () => unknown): () => void {
	const back = () => {
		if (document.visibilityState === 'visible') void reload();
	};
	document.addEventListener('visibilitychange', back);
	return () => document.removeEventListener('visibilitychange', back);
}

/**
 * Call `read` every `ms` while the tab is shown, for the pages that poll
 * what homeCore doesn't announce. A hidden tab skips its turns; shown again,
 * it reads at once if a turn was missed, then keeps the beat. Returns the
 * way to stop.
 */
export function whileShown(read: () => unknown, ms: number): () => void {
	let missed = false;
	const tick = () => {
		if (document.hidden) missed = true;
		else void read();
	};
	const back = () => {
		if (document.visibilityState !== 'visible' || !missed) return;
		missed = false;
		void read();
	};
	const every = setInterval(tick, ms);
	document.addEventListener('visibilitychange', back);
	return () => {
		clearInterval(every);
		document.removeEventListener('visibilitychange', back);
	};
}
