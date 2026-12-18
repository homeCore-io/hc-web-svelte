/**
 * The time, for "open for 5 min" and "offline · 3 h": `now` moves every 30
 * seconds, which is finer than any of those say, and everything that shows
 * a device reads it. A running timer counts in seconds: while one is on
 * screen (`hold`), `seconds` moves every second, and only the timer reads
 * it, so the rest of the page isn't worked out again every second.
 */
class Clock {
	now = $state(Date.now());
	/** Every second while something is held; otherwise moves with `now`. */
	seconds = $state(Date.now());
	#timer: ReturnType<typeof setInterval> | null = null;
	#fast: ReturnType<typeof setInterval> | null = null;
	#held = 0;

	start(): void {
		this.#timer ??= setInterval(() => {
			this.now = Date.now();
			this.seconds = this.now;
		}, 30_000);
	}

	/** Move `seconds` every second until the returned function is called. */
	hold(): () => void {
		this.#held += 1;
		if (this.#held === 1) {
			this.seconds = Date.now();
			this.#fast = setInterval(() => (this.seconds = Date.now()), 1_000);
		}
		let done = false;
		return () => {
			if (done) return;
			done = true;
			this.#held -= 1;
			if (this.#held === 0 && this.#fast !== null) {
				clearInterval(this.#fast);
				this.#fast = null;
			}
		};
	}
}

export const clock = new Clock();
