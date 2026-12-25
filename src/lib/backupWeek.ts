/**
 * The week of backups, a day at a time, for Data and backups: which days have
 * a kept backup, and which were missed. Also whether the disk is running low.
 */

export interface BackupDay {
	/** Midnight that day, in the reader's own time (ms). */
	at: number;
	/** The newest backup made that day, if any. */
	backup?: { name: string; bytes: number; created_at: string };
	/**
	 * A backup was due and none is kept. Days before the oldest kept backup
	 * aren't missed: older ones are dropped as new ones are made.
	 */
	missed: boolean;
	today: boolean;
}

const DAY = 86_400_000;
/** How long past its time a backup may run before the day counts as missed. */
const GRACE = 3 * 3_600_000;

const midnight = (t: number) => {
	const d = new Date(t);
	return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
const nextDay = (t: number) => {
	const d = new Date(t);
	return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
};

/**
 * The last `days` days, oldest first, ending today. A day is missed when it
 * lies between the oldest and newest kept backups without one, or after the
 * newest when the next was due (plus a few hours) before that day ended, or
 * before now for today. Only a schedule of a day or less can miss a day.
 */
export function backupWeek(
	backups: { name: string; bytes: number; created_at: string }[],
	everyHours: number,
	now: number,
	days = 7
): BackupDay[] {
	const made = backups
		.map((b) => ({ b, t: Date.parse(b.created_at) }))
		.filter((x) => Number.isFinite(x.t))
		.sort((a, b) => a.t - b.t);
	const oldest = made[0]?.t;
	const newest = made[made.length - 1]?.t;
	const daily = everyHours > 0 && everyHours <= 24;
	const out: BackupDay[] = [];
	let start = midnight(now);
	for (let i = 0; i < days; i++) {
		const end = nextDay(start);
		const here = made.filter((x) => x.t >= start && x.t < end);
		const backup = here[here.length - 1]?.b;
		let missed = false;
		if (!backup && daily && oldest !== undefined && newest !== undefined) {
			if (start > oldest && end <= newest) missed = true;
			else if (start > newest) {
				const dueBy = newest + everyHours * 3_600_000 + GRACE;
				missed = dueBy < Math.min(end, now);
			}
		}
		out.unshift({ at: start, backup, missed, today: i === 0 });
		start = midnight(start - DAY / 2);
	}
	return out;
}

/** Why the disk is low, in a line; `null` while there's room. */
export function lowDisk(
	disk: { total_bytes: number; free_bytes: number },
	newestBackupBytes: number
): string | null {
	if (disk.total_bytes > 0 && disk.free_bytes < disk.total_bytes / 10)
		return 'Less than a tenth of the disk is free.';
	if (newestBackupBytes > 0 && disk.free_bytes < newestBackupBytes * 3)
		return 'Room for fewer than three more backups.';
	return null;
}

/** A bar's shares of the disk, in percent: history, backups, the rest in use, free. */
export function diskShares(
	disk: { total_bytes: number; free_bytes: number },
	historyBytes: number,
	backupsBytes: number
): { history: number; backups: number; other: number; free: number; otherBytes: number } {
	const total = Math.max(1, disk.total_bytes);
	const used = Math.max(0, disk.total_bytes - disk.free_bytes);
	const history = Math.min(historyBytes, used);
	const backups = Math.min(backupsBytes, used - history);
	const otherBytes = Math.max(0, used - history - backups);
	const pct = (n: number) => (n / total) * 100;
	return {
		history: pct(history),
		backups: pct(backups),
		other: pct(otherBytes),
		free: pct(disk.free_bytes),
		otherBytes
	};
}
