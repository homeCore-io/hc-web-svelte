/**
 * A small line of one reading over a span (the Everywhere Climate tiles):
 * the points as an SVG path that fills its box, top to bottom being the
 * reading's own high and low over the span.
 */
export interface SparkPoint {
	t: number;
	v: number;
}

export interface Spark {
	/** The line. */
	line: string;
	/** The same, closed along the bottom, to fill under it. */
	area: string;
	low: number;
	high: number;
}

/** homeCore's history rows as points in time order, the unreadable ones dropped. */
export function sparkPoints(rows: { value: unknown; recorded_at: string }[]): SparkPoint[] {
	return rows
		.map((r) => ({ t: Date.parse(r.recorded_at), v: Number(r.value) }))
		.filter((p) => typeof p.v === 'number' && Number.isFinite(p.t) && Number.isFinite(p.v))
		.sort((a, b) => a.t - b.t);
}

/**
 * The path for `points` between `start` and `end`, in a box `w` by `h`. The
 * reading now (`current`) continues the line to the end, so a change seen live
 * shows without asking again. Nothing with fewer than two points to join.
 */
export function sparkOf(
	points: SparkPoint[],
	start: number,
	end: number,
	w: number,
	h: number,
	current?: number
): Spark | null {
	const all = points.filter((p) => p.t >= start && p.t <= end);
	if (current !== undefined && Number.isFinite(current)) all.push({ t: end, v: current });
	if (all.length < 2 || end <= start) return null;
	let low = Infinity;
	let high = -Infinity;
	for (const p of all) {
		if (p.v < low) low = p.v;
		if (p.v > high) high = p.v;
	}
	// A flat day is a line through the middle, not along an edge.
	const range = high - low || 1;
	const pad = 2;
	const x = (t: number) => ((t - start) / (end - start)) * w;
	const y = (v: number) => (high === low ? h / 2 : pad + (1 - (v - low) / range) * (h - 2 * pad));
	const r = (n: number) => Math.round(n * 10) / 10;
	const line = all.map((p, i) => `${i ? 'L' : 'M'}${r(x(p.t))} ${r(y(p.v))}`).join('');
	const area = `${line}L${r(x(all.at(-1)!.t))} ${h}L${r(x(all[0]!.t))} ${h}Z`;
	return { line, area, low, high };
}
