/**
 * How far back homeCore keeps device history (`[storage]
 * history_retention_days`, core 0.1.134; reported by `/system/status`).
 * Readings older than that are deleted, so a chart reaching further back is
 * empty there for a reason the person should be told. `days` is 0 when
 * everything is kept, and null when homeCore didn't say (an older core).
 */

const DAY = 24 * 3600_000;

/** How long history is kept, in ms, or null when there's no limit (or none known). */
export function keptMs(days: number | null | undefined): number | null {
	return typeof days === 'number' && days > 0 ? days * DAY : null;
}

/** Whether a window `span` long, ending `endAgo` ms ago, starts before what's kept. */
export function reachesPastKept(
	days: number | null | undefined,
	span: number,
	endAgo = 0
): boolean {
	const kept = keptMs(days);
	return kept !== null && endAgo + span > kept;
}

/**
 * Whether stepping one more `period` back still shows anything: the window
 * `ago + 1` periods back ends after the oldest reading kept.
 */
export function canGoEarlier(
	days: number | null | undefined,
	period: number,
	ago: number
): boolean {
	const kept = keptMs(days);
	return kept === null || (ago + 1) * period < kept;
}

/** "30 days", "a day", or null when there's no limit. */
export function keptText(days: number | null | undefined): string | null {
	if (keptMs(days) === null) return null;
	return days === 1 ? 'a day' : `${days} days`;
}
