// The small drawing under a figure on Settings and System: a strip of pips
// (one per plugin, one per alert), a meter, a line, or a bar in parts. All
// of it from what homeCore reports; nothing is drawn that it does not say.
import { isRunning, noticesOf, type PluginRecord } from './plugins.js';

export type PipTone = 'good' | 'bad' | 'warn' | 'off' | 'info';

export interface Part {
	label: string;
	share: number;
	tone: 'history' | 'state' | 'backups' | 'other' | 'free';
}

export type Draw =
	| { kind: 'pips'; pips: { key: string; tone: PipTone; title: string }[] }
	| { kind: 'meter'; share: number; bad?: boolean }
	| { kind: 'spark'; points: string }
	| { kind: 'parts'; parts: Part[] };

/** The most pips a strip draws; past it the strip is cut, and the count says the rest. */
export const PIPS = 28;

/** A pip per plugin, trouble first: running, running with a notice, not running, turned off. */
export function pluginPips(list: PluginRecord[], name: (p: PluginRecord) => string): Draw {
	const tone = (p: PluginRecord): PipTone =>
		!p.enabled
			? 'off'
			: !isRunning(p)
				? 'bad'
				: noticesOf(p).some((n) => n.level === 'error' || n.level === 'warning')
					? 'warn'
					: 'good';
	const rank: Record<PipTone, number> = { bad: 0, warn: 1, good: 2, info: 3, off: 4 };
	const word: Record<PipTone, string> = {
		bad: 'not running',
		warn: 'needs a look',
		good: 'running',
		info: '',
		off: 'turned off'
	};
	return {
		kind: 'pips',
		pips: list
			.map((p) => ({ key: p.plugin_id, tone: tone(p), title: `${name(p)}: ${word[tone(p)]}` }))
			.sort((a, b) => rank[a.tone] - rank[b.tone] || a.title.localeCompare(b.title))
			.slice(0, PIPS)
	};
}

/** A pip per alert, the worst first. */
export function alertPips(
	list: { id: string; severity: 'info' | 'warning' | 'error' | 'critical'; message: string }[]
): Draw {
	const tone = (s: string): PipTone =>
		s === 'critical' || s === 'error' ? 'bad' : s === 'warning' ? 'warn' : 'info';
	const rank: Record<string, number> = { critical: 0, error: 1, warning: 2, info: 3 };
	return {
		kind: 'pips',
		pips: [...list]
			.sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9) || a.id.localeCompare(b.id))
			.slice(0, PIPS)
			.map((a) => ({ key: a.id, tone: tone(a.severity), title: a.message }))
	};
}

/** How much of `all` is `part`, 0 to 1; 0 for an empty whole. */
export const shareOf = (part: number, all: number): number =>
	all > 0 ? Math.max(0, Math.min(1, part / all)) : 0;

/**
 * How far the last backup is toward being due: full the moment it is made,
 * empty (and bad) once `dueDays` have passed or when there has never been one.
 */
export function backupMeter(lastBackupAt: string | null, dueDays: number, now = Date.now()): Draw {
	if (!lastBackupAt) return { kind: 'meter', share: 0, bad: true };
	const days = (now - Date.parse(lastBackupAt)) / 86_400_000;
	if (!Number.isFinite(days)) return { kind: 'meter', share: 0, bad: true };
	return { kind: 'meter', share: 1 - shareOf(days, dueDays), bad: days > dueDays };
}

/**
 * The disk the data lives on, in parts: device history, the house's state,
 * the backups homeCore keeps, everything else on it, and what is free.
 * Undefined when homeCore does not report the disk.
 */
export function diskParts(s: {
	disk?: { total_bytes: number; free_bytes: number } | null;
	history_db_bytes: number;
	state_db_bytes: number;
	backups_bytes?: number | null;
}): Part[] | undefined {
	const total = s.disk?.total_bytes ?? 0;
	if (!s.disk || total <= 0) return undefined;
	const free = Math.max(0, Math.min(total, s.disk.free_bytes));
	const used = total - free;
	const history = Math.min(used, Math.max(0, s.history_db_bytes));
	const state = Math.min(used - history, Math.max(0, s.state_db_bytes));
	const backups = Math.min(used - history - state, Math.max(0, s.backups_bytes ?? 0));
	const other = used - history - state - backups;
	const parts: Part[] = [
		{ label: 'History', share: history / total, tone: 'history' },
		{ label: 'State', share: state / total, tone: 'state' },
		{ label: 'Backups', share: backups / total, tone: 'backups' },
		{ label: 'Everything else', share: other / total, tone: 'other' },
		{ label: 'Free', share: free / total, tone: 'free' }
	];
	return parts.filter((p) => p.share > 0);
}
